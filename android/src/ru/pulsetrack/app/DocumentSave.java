package ru.pulsetrack.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.webkit.URLUtil;
import android.webkit.WebView;
import android.widget.Toast;
import org.json.JSONObject;
import java.io.IOException;
import java.io.OutputStream;
import java.util.UUID;

// WebView cannot pass blob: URLs to Android's HTTP download manager. Read only the
// requested same-origin document and let the user choose its destination with SAF.
final class DocumentSave {
    static final int SAVE = 12;
    private static final int LIMIT = 24 * 1024 * 1024;
    private final Activity host;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private WebView source;
    private String key;
    private byte[] ready;
    private String filename, mime;

    DocumentSave(Activity host) { this.host = host; }

    void begin(WebView view, String url, String disposition, String type) {
        if (source != null || ready != null || !Links.trusted(view.getUrl()) || !Links.downloadable(url)) return;
        source = view;
        mime = type == null || type.isEmpty() ? "application/octet-stream" : type.split(";",2)[0];
        String guess = url.startsWith("blob:") ? "https://pulse-track.ru/Pulse" : url;
        filename = Links.filename(URLUtil.guessFileName(guess, disposition, mime));
        String id = "pulse" + UUID.randomUUID().toString().replace("-", "");
        key = id;
        String slot = "window." + id;
        String js = "(()=>{const slot=" + slot + "={s:0};fetch(" + JSONObject.quote(url)
                + ",{redirect:'error'}).then(r=>{if(!r.ok)throw Error();return r.blob()})"
                + ".then(b=>{if(!b.size||b.size>" + LIMIT + ")throw Error();const reader=new FileReader();"
                + "reader.onerror=()=>slot.s=-1;reader.onload=()=>{slot.data=reader.result.split(',')[1];slot.s=1};"
                + "reader.readAsDataURL(b)}).catch(()=>slot.s=-1);return true})()";
        view.evaluateJavascript(js, answer -> poll(id, 0));
    }

    private boolean current(String id) {
        if (source == null || !id.equals(key)) return false;
        if (Links.trusted(source.getUrl())) return true;
        cancel();
        return false;
    }

    private void poll(String id, int count) {
        if (!current(id)) return;
        source.evaluateJavascript("window." + id + ".s", status -> {
            if (!current(id)) return;
            if ("1".equals(status)) read(id, new StringBuilder());
            else if ("0".equals(status) && count < 300) ui.postDelayed(() -> poll(id, count + 1), 100);
            else failed();
        });
    }

    private void read(String id, StringBuilder data) {
        if (!current(id)) return;
        int n = data.length();
        source.evaluateJavascript("window." + id + ".data.slice(" + n + "," + (n + 131072) + ")", raw -> {
            if (!current(id)) return;
            if (raw == null || raw.length() < 2 || raw.charAt(0) != '"' || raw.length() > 131074) {
                failed(); return;
            }
            data.append(raw, 1, raw.length() - 1);
            if (data.length() > LIMIT * 4 / 3) { failed(); return; }
            if (raw.length() == 131074) { read(id, data); return; }
            clearPage();
            try {
                ready = Base64.decode(data.toString(), Base64.DEFAULT);
                if (ready.length == 0) { failed(); return; }
                host.startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType(mime).putExtra(Intent.EXTRA_TITLE, filename), SAVE);
            } catch (IllegalArgumentException | ActivityNotFoundException e) { failed(); }
        });
    }

    void destination(Uri uri) {
        byte[] bytes = ready;
        ready = null;
        if (uri == null || bytes == null || !"content".equals(uri.getScheme())) return;
        new Thread(() -> {
            try (OutputStream out = host.getContentResolver().openOutputStream(uri, "wt")) {
                if (out == null) throw new IOException();
                out.write(bytes);
            } catch (IOException | RuntimeException e) {
                ui.post(() -> notifyUser("Не удалось сохранить файл."));
                return;
            }
            ui.post(() -> notifyUser("Файл сохранён."));
        }, "PulseDocument").start();
    }

    void closed(WebView view) { if (source == view) cancel(); }
    private void notifyUser(String text) {
        if (!host.isDestroyed()) Toast.makeText(host, text, Toast.LENGTH_SHORT).show();
    }
    private void clearPage() {
        if (source != null) source.evaluateJavascript("delete window." + key, null);
        key = null;
        source = null;
    }
    private void failed() { cancel(); notifyUser("Не удалось получить файл. Максимум 24 МБ."); }
    void cancel() { clearPage(); ready = null; }
}
