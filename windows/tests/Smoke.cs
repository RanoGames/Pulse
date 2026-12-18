// Run from the isolated /EXTRACTONLY output, never from an installed profile.
using System;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;

internal static class Smoke
{
    const BindingFlags Internal = BindingFlags.Instance | BindingFlags.NonPublic;
    static Form window;
    static T Field<T>(string name) { return (T)window.GetType().GetField(name, Internal).GetValue(window); }
    static void Check(bool ok, string description)
    {
        if (!ok) throw new Exception(description);
        Console.WriteLine("OK " + description);
    }

    static async Task WaitFor(Func<bool> ready, int seconds)
    {
        for (int n = 0; n < seconds * 5; n++)
        {
            if (ready()) return;
            await Task.Delay(200);
        }
        throw new TimeoutException("Page load");
    }

    static async Task CheckApplication()
    {
        await WaitFor(() => Field<WebView2>("view") != null && Field<WebView2>("view").CoreWebView2 != null, 15);
        var web = Field<WebView2>("view").CoreWebView2;
        web.IsMuted = true;
        web.PermissionRequested += (s, e) => e.State = CoreWebView2PermissionState.Deny;
        await WaitFor(() => !Field<Panel>("cover").Visible || Field<Button>("action").Visible, 42);
        if (Field<Panel>("cover").Visible) {
            Console.WriteLine("Network " + Field<Label>("caption").Text);
            Check(Field<Button>("connect").Visible, "Connection error offers a choice");
            return;
        }
        await WaitFor(() => web.DocumentTitle.Contains("Регистрация") || web.DocumentTitle.Contains("Вход"), 12);
        var result = await web.ExecuteScriptAsync("document.querySelectorAll('input').length >= 2 && !!document.querySelector('input[type=password]')");
        Check(result == "true", "Login and password fields");
        Check(await web.ExecuteScriptAsync("!!document.createElement('canvas').getContext('webgl2')") == "true", "WebGL 2");
        Check(await web.ExecuteScriptAsync("document.querySelector('link[rel=manifest]')===null") == "true", "No browser installation prompt");
        Check(!web.Settings.AreHostObjectsAllowed && !web.Settings.IsWebMessageEnabled, "No native web bridge");
        string title = web.DocumentTitle;
        web.Navigate("https://pulse-track.ru/hr");
        await WaitFor(() => web.Source.EndsWith("/hr") && web.DocumentTitle != title && web.DocumentTitle.Length > 0, 30);
        await Task.Delay(1400);
        Check(await web.ExecuteScriptAsync("document.body.innerText.length > 10 && !!document.querySelector('input')") == "true", "HR entry");
    }

    [STAThread]
    static int Main(string[] args)
    {
        Console.OutputEncoding = System.Text.Encoding.UTF8;
        if (Directory.Exists("UserData") || File.Exists("Uninstall.exe")) return 5;
        int code = 1;
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        var assembly = Assembly.LoadFrom("Pulse.exe");
        var links = assembly.GetType("PulseTrack.Links").GetMethod("IsPulse", BindingFlags.Static | BindingFlags.NonPublic);
        Func<string, bool> trusted = s => (bool)links.Invoke(null, new object[] { s });
        Check(trusted("https://pulse-track.ru/hr") && trusted("https://pulse-track.ru:443/?desktop=windows"), "App routes");
        Check(new [] { "https://pulse-track.ru.example.org/", "http://pulse-track.ru/", "https://pulse-track.ru:1234/",
            "file:///test", "https://user@pulse-track.ru/", "about:blank" }.All(s => !trusted(s)), "Other origins stay out");
        window = (Form)Activator.CreateInstance(assembly.GetType("PulseTrack.PulseWindow"), Internal, null,
            new object[] { false }, null);
        window.Opacity = 0;
        window.ShowInTaskbar = false;
        window.Width = 1180;
        window.Height = 650;
        window.Shown += async delegate {
            try
            {
                await CheckApplication();
                if (args.Contains("--direct"))
                {
                    window.GetType().GetMethod("NetworkError", Internal).Invoke(window, new object[] {true});
                    Check(Field<Button>("connect").Visible, "Manual direct option");
                    await (Task)window.GetType().GetMethod("ConnectDirectly", Internal).Invoke(window, null);
                    Check(Field<object>("direct") != null, "Manual connection selected");
                    await CheckApplication();
                }
                Check(!Field<Panel>("cover").Visible, "App visible");
                code = 0;
            }
            catch (Exception ex) { Console.WriteLine(ex.ToString()); }
            finally { window.Close(); }
        };
        Application.Run(window);
        return code;
    }
}
