package ru.pulsetrack.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Message;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

public final class MainActivity extends Activity {
    private static final int PICK = 10, AUDIO = 11;
    private static final int SURFACE = 0xfff4f7f3;
    private final List<Tab> tabs = new ArrayList<>();
    private FrameLayout content;
    private ValueCallback<Uri[]> picker;
    private PermissionRequest microphone;
    private WebView micSource;
    private DocumentSave documents;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        content = new FrameLayout(this);
        content.setBackgroundColor(SURFACE);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            content.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets safe = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(content);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        }
        documents = new DocumentSave(this);
        if (WebView.getCurrentWebViewPackage() == null) {
            showMissingWebView();
            return;
        }
        Tab main = addTab();
        if (state == null || main.web.restoreState(state) == null)
            main.web.loadUrl(Links.HOME);
    }

    private void showMissingWebView() {
        TextView error = new TextView(this);
        error.setGravity(Gravity.CENTER);
        error.setText("Для запуска Пульса обнови Android System WebView и снова открой приложение.");
        error.setPadding(48, 48, 48, 48);
        content.addView(error);
    }

    private Tab top() {
        return tabs.isEmpty() ? null : tabs.get(tabs.size() - 1);
    }

    private Tab addTab() {
        if (top() != null) top().layout.setVisibility(View.GONE);
        Tab tab = new Tab();
        tabs.add(tab);
        content.addView(tab.layout);
        return tab;
    }

    private void close(Tab tab) {
        if (!tabs.remove(tab)) return;
        documents.closed(tab.web);
        if (micSource == tab.web) answerMicrophone(false);
        content.removeView(tab.layout);
        tab.layout.removeView(tab.web);
        tab.web.destroy();
        if (top() != null) top().layout.setVisibility(View.VISIBLE);
    }

    private void back() {
        Tab tab = top();
        if (tab != null && tab.web.canGoBack()) tab.web.goBack();
        else if (tabs.size() > 1) close(tab);
        else finish();
    }

    @Override public void onBackPressed() { back(); }

    @Override protected void onSaveInstanceState(Bundle state) {
        if (!tabs.isEmpty()) tabs.get(0).web.saveState(state);
        super.onSaveInstanceState(state);
    }

    @Override protected void onDestroy() {
        if (picker != null) picker.onReceiveValue(null);
        if (documents != null) documents.cancel();
        while (top() != null) close(top());
        super.onDestroy();
    }

    private void browser(String url) {
        if (!Links.web(url)) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE));
        } catch (ActivityNotFoundException | SecurityException ex) {
            Toast.makeText(this, "Не удалось открыть ссылку в браузере.", Toast.LENGTH_SHORT).show();
        }
    }

    private int dp(int size) { return Math.round(getResources().getDisplayMetrics().density * size); }

    private final class Tab {
        final FrameLayout layout = new FrameLayout(MainActivity.this);
        final WebView web = new WebView(MainActivity.this);
        final LinearLayout cover = new LinearLayout(MainActivity.this);
        final TextView message = new TextView(MainActivity.this);
        final Button retry = new Button(MainActivity.this);
        final ProgressBar busy = new ProgressBar(MainActivity.this);
        final boolean popup = !tabs.isEmpty();
        boolean first = true, failed;
        String address = Links.HOME;

        Tab() {
            layout.setBackgroundColor(SURFACE);
            web.setBackgroundColor(SURFACE);
            layout.addView(web);
            cover.setOrientation(LinearLayout.VERTICAL);
            cover.setGravity(Gravity.CENTER);
            cover.setBackgroundColor(SURFACE);
            cover.setPadding(dp(20), 0, dp(20), 0);
            ImageView logo = new ImageView(MainActivity.this);
            logo.setImageResource(R.drawable.pulse);
            logo.setContentDescription("Пульс");
            cover.addView(logo, dp(76), dp(76));
            message.setTextColor(Color.rgb(16, 55, 45));
            message.setGravity(Gravity.CENTER);
            message.setTextSize(17);
            message.setPadding(0, dp(18), 0, dp(16));
            cover.addView(message);
            cover.addView(busy, dp(30), dp(30));
            retry.setText("Повторить");
            retry.setAllCaps(false);
            retry.setOnClickListener(v -> { loading(); web.loadUrl(address); });
            cover.addView(retry);
            layout.addView(cover);
            loading();

            WebSettings settings = web.getSettings();
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            settings.setAllowFileAccess(false);
            settings.setAllowContentAccess(false);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
            settings.setSupportMultipleWindows(true);
            settings.setJavaScriptCanOpenWindowsAutomatically(false);
            settings.setMediaPlaybackRequiresUserGesture(true);
            web.setWebViewClient(new Navigation());
            web.setWebChromeClient(new Chrome());
            web.setDownloadListener((url, agent, disposition, mime, size) -> {
                if (top() == this && Links.trusted(web.getUrl()) && Links.downloadable(url))
                    documents.begin(web, url, disposition, mime);
            });
        }

        void loading() {
            failed = false;
            cover.setVisibility(View.VISIBLE);
            busy.setVisibility(View.VISIBLE);
            retry.setVisibility(View.GONE);
            message.setText("Открываем Пульс…");
        }

        void error() {
            failed = true;
            busy.setVisibility(View.GONE);
            retry.setVisibility(View.VISIBLE);
            message.setText("Не удалось открыть Пульс.\nПроверь подключение к интернету.");
            cover.setVisibility(View.VISIBLE);
        }

        private final class Navigation extends WebViewClient {
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                String url = request.getUrl().toString();
                if (Links.trusted(url)) {
                    if ("/api/v1/guide.pdf".equals(request.getUrl().getPath())) {
                        browser(url);
                        if (popup && first) w.post(() -> close(Tab.this));
                        return true;
                    }
                    return false;
                }
                if (popup && "about:blank".equals(url)) return false;
                if (!request.isRedirect() && (request.hasGesture() || (popup && first))) browser(url);
                if (popup && first) w.post(() -> close(Tab.this));
                return true;
            }

            @Override public void onPageStarted(WebView w, String url, android.graphics.Bitmap icon) {
                if (popup && "about:blank".equals(url)) return;
                if (!Links.trusted(url)) { w.stopLoading(); error(); return; }
                first = false;
                failed = false;
                address = url;
            }

            @Override public void onPageFinished(WebView w, String url) {
                if (!failed && Links.trusted(url)) cover.setVisibility(View.GONE);
            }

            @Override public void onReceivedError(WebView w, WebResourceRequest req, WebResourceError why) {
                if (req.isForMainFrame()) error();
            }

            @Override public void onReceivedHttpError(WebView w, WebResourceRequest req, WebResourceResponse error) {
                if (req.isForMainFrame() && error.getStatusCode() >= 500) error();
            }
        }

        private final class Chrome extends WebChromeClient {
            @Override public boolean onCreateWindow(WebView w, boolean dialog, boolean user, Message result) {
                if (!user || tabs.size() >= 6 || top() != Tab.this || !Links.trusted(w.getUrl())) return false;
                WebView.WebViewTransport transport = (WebView.WebViewTransport) result.obj;
                transport.setWebView(addTab().web);
                result.sendToTarget();
                return true;
            }

            @Override public void onCloseWindow(WebView w) {
                if (popup) w.post(() -> close(Tab.this));
            }

            @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> callback,
                                                        FileChooserParams params) {
                if (!Links.trusted(w.getUrl()) || top() != Tab.this || picker != null) return false;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*")
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                picker = callback;
                try { startActivityForResult(intent, PICK); }
                catch (ActivityNotFoundException ex) { picker = null; callback.onReceiveValue(null); }
                return true;
            }

            @Override public void onPermissionRequest(PermissionRequest request) {
                if (top() != Tab.this || microphone != null || !Links.trusted(web.getUrl()) ||
                    !Links.trusted(request.getOrigin().toString()) ||
                    !Arrays.asList(request.getResources()).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) {
                    request.deny();
                    return;
                }
                microphone = request;
                micSource = web;
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("Голосовой ввод")
                        .setMessage("Разрешить Пульсу использовать микрофон для этого ответа?")
                        .setPositiveButton("Разрешить", (d, which) -> {
                            if (microphone != request) return;
                            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED)
                                answerMicrophone(true);
                            else requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, AUDIO);
                        })
                        .setNegativeButton("Отмена", (d, which) -> { if (microphone == request) answerMicrophone(false); })
                        .setOnCancelListener(d -> { if (microphone == request) answerMicrophone(false); }).show();
            }

            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                if (request == microphone) { microphone = null; micSource = null; }
            }
        }
    }

    private void answerMicrophone(boolean allowed) {
        if (microphone == null) return;
        if (allowed && top() != null && top().web == micSource && Links.trusted(micSource.getUrl()))
            microphone.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE });
        else microphone.deny();
        microphone = null;
        micSource = null;
    }

    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code == AUDIO) answerMicrophone(results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED);
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == PICK && picker != null) {
            List<Uri> files = new ArrayList<>();
            if (result == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    for (int i = 0; i < data.getClipData().getItemCount(); i++)
                        files.add(data.getClipData().getItemAt(i).getUri());
                } else files.add(data.getData());
            }
            files.removeIf(u -> u == null || !"content".equals(u.getScheme()));
            picker.onReceiveValue(files.isEmpty() ? null : files.toArray(new Uri[0]));
            picker = null;
        }
        if (code == DocumentSave.SAVE) documents.destination(result == RESULT_OK && data != null ? data.getData() : null);
    }
}
