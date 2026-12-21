// NStudio.exe - opens NStudio like a normal Windows program.
// Starts the local NStudio engine (START-NSTUDIO.bat) hidden, shows a small
// setup screen on the first run, then opens the editor in its own app window
// and stays in the system tray until you quit.
// Built with the C# compiler that ships with Windows (C# 5): see build-installer.ps1.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

static class NStudioLauncher
{
    public const string Version = "1.0";
    public const string Credit = "MADE BY n1r0ntv";
    const string DefaultUrl = "http://localhost:8765/";

    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

    [STAThread]
    static void Main(string[] args)
    {
        try { SetProcessDPIAware(); } catch { }
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        string root = AppDomain.CurrentDomain.BaseDirectory;
        if (args.Length > 0 && args[0] == "--uninstall") { Uninstall(root, args.Length > 1 && args[1] == "/S"); return; }
        if (!File.Exists(Path.Combine(root, "dist", "index.html")))
        {
            MessageBox.Show("NStudio files are missing. Please run NStudio-Setup.exe again.", "NStudio", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return;
        }
        bool created;
        using (var one = new Mutex(true, "NStudio-launcher-1", out created))
        {
            if (!created || ServerUp(DefaultUrl))
            {
                // Already running: just open another editor window.
                if (ServerUp(DefaultUrl)) OpenApp(DefaultUrl);
                else MessageBox.Show("NStudio is still starting. It will open in a moment.", "NStudio");
                return;
            }
            Application.Run(new StartForm(root));
        }
    }

    public static Icon AppIcon()
    {
        try { return Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { return SystemIcons.Application; }
    }

    public static bool ServerUp(string url)
    {
        try
        {
            var req = (HttpWebRequest)WebRequest.Create(url + "version.json");
            req.Timeout = 1200; req.Proxy = null;
            using (var res = (HttpWebResponse)req.GetResponse())
            using (var r = new StreamReader(res.GetResponseStream()))
                return res.StatusCode == HttpStatusCode.OK && r.ReadToEnd().Contains("version");
        }
        catch { return false; }
    }

    static string AppPath(string exe)
    {
        foreach (var hive in new[] { Registry.CurrentUser, Registry.LocalMachine })
        {
            using (var k = hive.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\App Paths\" + exe))
            {
                var v = k == null ? null : k.GetValue("") as string;
                if (!string.IsNullOrEmpty(v) && File.Exists(v.Trim('"'))) return v.Trim('"');
            }
        }
        return null;
    }

    // Opens the editor in an app window (no tabs or address bar). Projects are saved
    // in the browser, so we use the person's default browser when it is Chrome,
    // otherwise Microsoft Edge, which every Windows 10/11 PC has.
    public static void OpenApp(string url)
    {
        string prog = "";
        try
        {
            using (var k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\http\UserChoice"))
                if (k != null) prog = (k.GetValue("ProgId") as string) ?? "";
        }
        catch { }
        string browser = null;
        if (prog.IndexOf("Chrome", StringComparison.OrdinalIgnoreCase) >= 0) browser = AppPath("chrome.exe");
        if (browser == null) browser = AppPath("msedge.exe");
        if (browser == null)
        {
            foreach (var p in new[] { Environment.GetEnvironmentVariable("ProgramFiles(x86)"), Environment.GetEnvironmentVariable("ProgramFiles") })
            {
                if (string.IsNullOrEmpty(p)) continue;
                var e = Path.Combine(p, @"Microsoft\Edge\Application\msedge.exe");
                if (File.Exists(e)) { browser = e; break; }
            }
        }
        try
        {
            if (browser != null) Process.Start(browser, "--app=" + url + " --start-maximized");
            else Process.Start(url);
        }
        catch (Exception ex) { MessageBox.Show("Could not open NStudio: " + ex.Message, "NStudio"); }
    }

    public static void KillTree(int pid)
    {
        try
        {
            var psi = new ProcessStartInfo("taskkill", "/PID " + pid + " /T /F") { CreateNoWindow = true, UseShellExecute = false };
            using (var p = Process.Start(psi)) p.WaitForExit(8000);
        }
        catch { }
    }

    static void Uninstall(string root, bool quiet)
    {
        if (!quiet && MessageBox.Show("Remove NStudio from this PC?\n\nThis deletes the program and the tools and AI models it downloaded. Projects saved in your browser are kept.",
            "Uninstall NStudio", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
        // Stop a running NStudio engine started from this folder.
        try
        {
            foreach (var p in Process.GetProcessesByName("python"))
            {
                try { if (p.MainModule.FileName.StartsWith(root, StringComparison.OrdinalIgnoreCase)) p.Kill(); } catch { }
            }
        }
        catch { }
        // Only remove shortcuts and the Apps entry that belong to this copy.
        string mine = Path.GetFullPath(root).TrimEnd('\\');
        bool owns = false;
        try
        {
            using (var k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\NStudio"))
            {
                var loc = k == null ? null : k.GetValue("InstallLocation") as string;
                owns = loc != null && string.Equals(Path.GetFullPath(loc).TrimEnd('\\'), mine, StringComparison.OrdinalIgnoreCase);
            }
        }
        catch { }
        if (owns) foreach (var lnk in new[] {
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "NStudio.lnk"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "NStudio.lnk") })
        {
            try { if (File.Exists(lnk)) File.Delete(lnk); } catch { }
        }
        if (owns) try { Registry.CurrentUser.DeleteSubKeyTree(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\NStudio", false); } catch { }
        // The running exe cannot delete its own folder, so a short-lived cmd does it after we exit.
        string dir = root.TrimEnd('\\');
        var psi = new ProcessStartInfo("cmd.exe", "/c ping 127.0.0.1 -n 3 >nul & rmdir /s /q \"" + dir + "\"")
        { CreateNoWindow = true, UseShellExecute = false, WorkingDirectory = Path.GetTempPath() };
        Process.Start(psi);
        if (!quiet) MessageBox.Show("NStudio has been removed.", "NStudio");
    }
}

class StartForm : Form
{
    readonly string root;
    readonly Label status = new Label();
    readonly ProgressBar bar = new ProgressBar();
    readonly TextBox log = new TextBox();
    readonly Button details = new Button();
    readonly NotifyIcon tray = new NotifyIcon();
    readonly System.Windows.Forms.Timer poll = new System.Windows.Forms.Timer();
    Process engine;
    string url = "http://localhost:8765/";
    bool opened, quitting;

    public StartForm(string root)
    {
        this.root = root;
        Text = "NStudio v" + NStudioLauncher.Version;
        Icon = NStudioLauncher.AppIcon();
        FormBorderStyle = FormBorderStyle.FixedSingle; MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(20, 24, 29); ForeColor = Color.FromArgb(233, 238, 243);
        Font = new Font("Segoe UI", 10f);
        ClientSize = new Size(460, 190);

        var title = new Label { Text = "NStudio", Font = new Font("Segoe UI Semibold", 20f), AutoSize = true, Location = new Point(22, 16) };
        var by = new Label { Text = "v" + NStudioLauncher.Version + " · " + NStudioLauncher.Credit, ForeColor = Color.FromArgb(83, 227, 209), AutoSize = true, Location = new Point(26, 58) };
        status.Text = "Starting NStudio..."; status.AutoSize = false; status.Location = new Point(24, 92); status.Size = new Size(412, 40);
        bar.Style = ProgressBarStyle.Marquee; bar.Location = new Point(24, 136); bar.Size = new Size(412, 8);
        details.Text = "Show details"; details.FlatStyle = FlatStyle.Flat; details.ForeColor = Color.FromArgb(170, 180, 191);
        details.Location = new Point(24, 152); details.Size = new Size(120, 28);
        details.Click += delegate { bool show = !log.Visible; log.Visible = show; ClientSize = new Size(460, show ? 420 : 190); details.Text = show ? "Hide details" : "Show details"; };
        log.Multiline = true; log.ReadOnly = true; log.ScrollBars = ScrollBars.Vertical; log.Visible = false;
        log.BackColor = Color.FromArgb(12, 14, 17); log.ForeColor = Color.FromArgb(185, 195, 205); log.Font = new Font("Consolas", 8.5f);
        log.Location = new Point(24, 190); log.Size = new Size(412, 214);
        Controls.AddRange(new Control[] { title, by, status, bar, details, log });

        var menu = new ContextMenuStrip();
        menu.Items.Add("Open NStudio", null, delegate { NStudioLauncher.OpenApp(url); });
        menu.Items.Add("Quit NStudio", null, delegate { Quit(); });
        tray.Icon = Icon; tray.Text = "NStudio v" + NStudioLauncher.Version; tray.ContextMenuStrip = menu;
        tray.DoubleClick += delegate { NStudioLauncher.OpenApp(url); };

        poll.Interval = 700; poll.Tick += delegate { Check(); };
        Shown += delegate { StartEngine(); };
    }

    void StartEngine()
    {
        var psi = new ProcessStartInfo("cmd.exe", "/c \"\"" + Path.Combine(root, "START-NSTUDIO.bat") + "\"\"")
        {
            WorkingDirectory = root, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardOutput = true, RedirectStandardError = true, RedirectStandardInput = true
        };
        psi.EnvironmentVariables["CLIP_STUDIO_NO_BROWSER"] = "1";
        psi.EnvironmentVariables["PYTHONUNBUFFERED"] = "1";
        psi.EnvironmentVariables["PYTHONIOENCODING"] = "utf-8";
        try
        {
            engine = Process.Start(psi);
            engine.StandardInput.Close(); // lets the final "pause" return
            engine.OutputDataReceived += (s, e) => Line(e.Data);
            engine.ErrorDataReceived += (s, e) => Line(e.Data);
            engine.BeginOutputReadLine(); engine.BeginErrorReadLine();
            poll.Start();
        }
        catch (Exception ex) { Fail("NStudio could not start: " + ex.Message); }
    }

    void Line(string text)
    {
        if (text == null) return;
        var m = Regex.Match(text, @"NStudio: (http://localhost:\d+/)");
        if (m.Success) url = m.Groups[1].Value;
        try
        {
            BeginInvoke((MethodInvoker)delegate
            {
                log.AppendText(text + Environment.NewLine);
                string t = text.Trim();
                if (t.Length > 0 && !opened && !t.StartsWith("Press any key")) status.Text = t.Length > 110 ? t.Substring(0, 110) + "..." : t;
            });
        }
        catch { }
    }

    void Check()
    {
        if (opened) { if (engine != null && engine.HasExited && !quitting) { poll.Stop(); tray.Visible = false; Close(); } return; }
        if (NStudioLauncher.ServerUp(url))
        {
            opened = true;
            NStudioLauncher.OpenApp(url);
            tray.Visible = true;
            tray.ShowBalloonTip(4000, "NStudio is running", "Close this from the tray icon (Quit NStudio) when you are done.", ToolTipIcon.Info);
            Hide();
            return;
        }
        if (engine != null && engine.HasExited)
        {
            poll.Stop();
            Fail("NStudio stopped during setup. Open \"Show details\" to see why, then try again.");
        }
    }

    void Fail(string message)
    {
        bar.Style = ProgressBarStyle.Continuous; bar.Value = 0;
        status.ForeColor = Color.FromArgb(255, 180, 120); status.Text = message;
        if (!log.Visible) details.PerformClick();
    }

    void Quit()
    {
        quitting = true; poll.Stop();
        if (engine != null && !engine.HasExited) NStudioLauncher.KillTree(engine.Id);
        tray.Visible = false;
        Application.Exit();
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (!quitting && engine != null && !engine.HasExited && !opened) NStudioLauncher.KillTree(engine.Id);
        tray.Visible = false;
        base.OnFormClosing(e);
    }
}
