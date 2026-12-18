using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Security.Principal;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("Пульс")]
[assembly: AssemblyProduct("Пульс")]
[assembly: AssemblyCompany("Pulse Track")]
[assembly: AssemblyDescription("Пульс для Windows")]
[assembly: AssemblyVersion("0.1.0.0")]
[assembly: AssemblyFileVersion("0.1.0.0")]

namespace PulseTrack
{
    internal static class Links
    {
        internal const string Home = "https://pulse-track.ru/?desktop=windows";
        internal const string Runtime = "https://developer.microsoft.com/microsoft-edge/webview2/#download";

        internal static bool IsWeb(string address, out Uri uri)
        {
            return Uri.TryCreate(address, UriKind.Absolute, out uri) &&
                (uri.Scheme == "https" || uri.Scheme == "http") &&
                !String.IsNullOrEmpty(uri.Host) && uri.UserInfo.Length == 0;
        }

        internal static bool IsPulse(string address)
        {
            Uri uri;
            return IsWeb(address, out uri) && uri.Scheme == "https" &&
                uri.IdnHost == "pulse-track.ru" && uri.IsDefaultPort;
        }

        internal static bool IsDocument(string address)
        {
            // Generated PDFs and calendars belong to the same web origin.
            return IsPulse(address) || address.StartsWith("blob:https://pulse-track.ru/", StringComparison.Ordinal);
        }
    }

    internal sealed class PulseWindow : Form
    {
        private WebView2 view;
        private CoreWebView2Environment environment;
        private readonly Panel cover = new Panel();
        private readonly Label caption = new Label();
        private readonly Label detail = new Label();
        private readonly Button action = new Button();
        private readonly Button connect = new Button();
        private DirectConnection direct;
        private readonly bool popup;
        private bool missingRuntime;
        private bool starting;
        private string retryAddress = Links.Home;
        private ulong latest;
        private readonly Timer timeout = new Timer { Interval = 18000 };

        internal PulseWindow(bool child)
        {
            popup = child;
            Text = "Пульс";
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            StartPosition = FormStartPosition.CenterScreen;
            AutoScaleMode = AutoScaleMode.Dpi;
            BackColor = Color.FromArgb(244, 247, 243);
            ForeColor = Color.FromArgb(18, 50, 43);
            var area = Screen.FromPoint(Cursor.Position).WorkingArea;
            MinimumSize = new Size(Math.Min(area.Width, 440), Math.Min(area.Height, 380));
            Size = new Size(Math.Min(1360, area.Width * 95 / 100), Math.Min(890, area.Height * 95 / 100));
            cover.Dock = DockStyle.Fill;
            Controls.Add(cover);
            caption.Font = new Font("Segoe UI", 22, FontStyle.Bold);
            caption.TextAlign = ContentAlignment.MiddleCenter;
            detail.Font = new Font("Segoe UI", 11);
            detail.TextAlign = ContentAlignment.MiddleCenter;
            detail.ForeColor = Color.FromArgb(64, 91, 83);
            action.Font = new Font("Segoe UI", 11, FontStyle.Bold);
            action.BackColor = Color.FromArgb(5, 116, 79);
            action.ForeColor = Color.White;
            action.FlatStyle = FlatStyle.Flat;
            action.FlatAppearance.BorderSize = 0;
            action.Cursor = Cursors.Hand;
            action.Click += async delegate {
                if (missingRuntime) OpenExternal(Links.Runtime);
                else await StartAsync();
            };
            connect.Text = "Подключиться напрямую";
            connect.Font = new Font("Segoe UI", 10, FontStyle.Bold);
            connect.BackColor = BackColor;
            connect.ForeColor = action.BackColor;
            connect.FlatStyle = FlatStyle.Flat;
            connect.Cursor = Cursors.Hand;
            connect.Click += async delegate { await ConnectDirectly(); };
            cover.Controls.AddRange(new Control[] { caption, detail, action, connect });
            cover.Resize += delegate { ArrangeCover(); };
            timeout.Tick += delegate {
                timeout.Stop();
                if (view != null && view.CoreWebView2 != null) view.CoreWebView2.Stop();
                NetworkError();
            };
            Status("Пульс", "Открываем твой кабинет…", null);
            if (!child) Shown += async delegate { await StartAsync(); };
            FormClosed += delegate {
                timeout.Dispose();
                if (direct != null) direct.Dispose();
            };
        }

        private void ArrangeCover()
        {
            int w = cover.ClientSize.Width, h = cover.ClientSize.Height;
            int unit = Math.Max(1, caption.Font.Height);
            int y = Math.Max(0, h / 2 - (connect.Visible ? 3 * unit : action.Visible ? 2 * unit : unit));
            caption.SetBounds(8, y, w - 16, unit + 6);
            detail.SetBounds(16, y + unit + 6, w - 32, unit * 2);
            int buttonWidth = Math.Min(w - 32, 7 * unit);
            action.SetBounds((w - buttonWidth) / 2, y + 3 * unit + 12, buttonWidth, unit + 10);
            connect.SetBounds(action.Left, action.Bottom + 8, buttonWidth, action.Height);
        }

        private void Status(string title, string message, string button)
        {
            caption.Text = title;
            detail.Text = message;
            action.Visible = button != null;
            connect.Visible = false;
            action.Text = button;
            cover.Visible = true;
            cover.BringToFront();
            ArrangeCover();
            if (view != null) view.Visible = false;
            if (button != null) action.Focus();
        }

        private void NetworkError(bool offerDirect = true)
        {
            bool choice = offerDirect && !popup && direct == null;
            Status("Нет связи с Пульсом", choice
                ? "При прямом подключении Пульс увидит твой обычный IP.\nВыбор действует до закрытия приложения."
                : "Проверь подключение к интернету и попробуй снова.", "Повторить");
            connect.Visible = choice;
            ArrangeCover();
        }

        private async Task ConnectDirectly()
        {
            if (popup || direct != null || starting) return;
            timeout.Stop();
            Status("Пульс", "Проверяем прямое подключение…", null);
            try
            {
                var connection = await Task.Run(() => DirectConnection.Create());
                if (IsDisposed || !cover.Visible) { connection.Dispose(); return; }
                direct = connection;
                Text = "Пульс · Прямое подключение";
                if (view != null) view.Dispose();
                view = null;
                await StartAsync();
            }
            catch (Exception)
            {
                if (!IsDisposed) Status("Нет соединения", "Прямое подключение недоступно. Попробуй обычное.", "Повторить");
            }
        }

        private void OpenExternal(string address)
        {
            Uri uri;
            if (!Links.IsWeb(address, out uri)) return;
            try { Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true }); }
            catch (System.ComponentModel.Win32Exception) {
                MessageBox.Show(this, "Не удалось запустить браузер. Проверь браузер по умолчанию.", "Пульс");
            }
        }

        private async Task StartAsync()
        {
            if (starting || IsDisposed) return;
            starting = true;
            missingRuntime = false;
            Status("Пульс", "Открываем твой кабинет…", null);
            try
            {
                if (view == null || view.CoreWebView2 == null)
                {
                    if (view != null) view.Dispose();
                    string folder = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "UserData",
                        WindowsIdentity.GetCurrent().User.Value);
                    var options = direct == null ? null : new CoreWebView2EnvironmentOptions(direct.BrowserArguments);
                    if (direct != null) folder += "-Direct";
                    var env = await CoreWebView2Environment.CreateAsync(null, folder, options);
                    if (IsDisposed) return;
                    await PrepareAsync(env);
                }
                if (!IsDisposed) view.CoreWebView2.Navigate(retryAddress);
            }
            catch (WebView2RuntimeNotFoundException)
            {
                if (IsDisposed) return;
                missingRuntime = true;
                Status("Нужен WebView2", "Установи Microsoft Edge WebView2 Runtime и заново открой Пульс.",
                    "Открыть сайт Microsoft");
            }
            catch (Exception)
            {
                if (!IsDisposed) {
                    if (view != null) view.Dispose();
                    view = null;
                    Status("Ошибка запуска", "Проверь WebView2 и доступ на запись в папку Пульса.", "Повторить");
                }
            }
            finally { starting = false; }
        }

        private async Task PrepareAsync(CoreWebView2Environment env)
        {
            environment = env;
            view = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = BackColor };
            Controls.Add(view);
            cover.BringToFront();
            await view.EnsureCoreWebView2Async(env);
            if (IsDisposed) return;
            var core = view.CoreWebView2;
            core.Settings.AreHostObjectsAllowed = false;
            core.Settings.IsWebMessageEnabled = false;
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;
            core.NavigationStarting += NavigationStarting;
            core.NavigationCompleted += NavigationCompleted;
            core.NewWindowRequested += NewWindowRequested;
            core.LaunchingExternalUriScheme += (s, e) => e.Cancel = true;
            core.PermissionRequested += (s, e) => {
                if (!Links.IsPulse(e.Uri) || !e.IsUserInitiated)
                    e.State = CoreWebView2PermissionState.Deny;
            };
            core.WindowCloseRequested += delegate { if (popup) Close(); };
            core.ProcessFailed += (s, e) => {
                if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited ||
                    e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited)
                    BeginInvoke(new Action(delegate {
                        if (IsDisposed || view == null || view.IsDisposed || view.CoreWebView2 != core) return;
                        timeout.Stop();
                        view.Dispose();
                        view = null;
                        Status("Окно закрыто", "Не удалось продолжить работу в этом окне.", "Открыть заново");
                    }));
            };
        }

        private void NavigationStarting(object sender, CoreWebView2NavigationStartingEventArgs e)
        {
            if (popup && e.Uri == "about:blank") return;
            if (!Links.IsDocument(e.Uri))
            {
                e.Cancel = true;
                if (e.IsUserInitiated && !e.IsRedirected) OpenExternal(e.Uri);
                return;
            }
            latest = e.NavigationId;
            if (Links.IsPulse(e.Uri)) retryAddress = e.Uri;
            timeout.Stop();
            timeout.Start();
        }

        private void NavigationCompleted(object sender, CoreWebView2NavigationCompletedEventArgs e)
        {
            if (e.NavigationId != latest || IsDisposed) return;
            timeout.Stop();
            if (!e.IsSuccess && e.WebErrorStatus == CoreWebView2WebErrorStatus.OperationCanceled) return;
            if (!e.IsSuccess || e.HttpStatusCode >= 500) {
                NetworkError(e.WebErrorStatus == CoreWebView2WebErrorStatus.Timeout ||
                    e.WebErrorStatus == CoreWebView2WebErrorStatus.CannotConnect ||
                    e.WebErrorStatus == CoreWebView2WebErrorStatus.ConnectionAborted ||
                    e.WebErrorStatus == CoreWebView2WebErrorStatus.ConnectionReset ||
                    e.WebErrorStatus == CoreWebView2WebErrorStatus.Disconnected);
                return;
            }
            cover.Visible = false;
            view.Visible = true;
            view.Focus();
        }

        private async void NewWindowRequested(object sender, CoreWebView2NewWindowRequestedEventArgs e)
        {
            e.Handled = true;
            if (!e.IsUserInitiated) return;
            if (e.Uri != "about:blank" && !Links.IsDocument(e.Uri)) { OpenExternal(e.Uri); return; }
            // HR opens about:blank first, then writes a one-time pass in that window's sessionStorage.
            var pending = e.GetDeferral();
            PulseWindow child = null;
            try
            {
                child = new PulseWindow(true);
                await child.PrepareAsync(environment);
                if (IsDisposed) { child.Dispose(); return; }
                e.NewWindow = child.view.CoreWebView2;
                child.Show();
            }
            catch (Exception)
            {
                if (child != null) child.Dispose();
                if (!IsDisposed) MessageBox.Show(this, "Не удалось открыть второе окно.", "Пульс");
            }
            finally { pending.Complete(); }
        }

        [STAThread]
        private static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new PulseWindow(false));
        }
    }
}
