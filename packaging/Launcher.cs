// NStudio.exe - opens NStudio like a normal Windows program.
// Starts the local NStudio engine (START-NSTUDIO.bat) hidden, shows a small
// setup screen on the first run, then opens the editor in its own app window
// and stays in the system tray until you quit.
// Built with the C# compiler that ships with Windows (C# 5): see build-installer.ps1.
using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: System.Reflection.AssemblyTitle("NStudio")]
[assembly: System.Reflection.AssemblyDescription("NStudio, the free video editor for clippers")]
[assembly: System.Reflection.AssemblyCompany("n1r0ntv")]
[assembly: System.Reflection.AssemblyProduct("NStudio")]
[assembly: System.Reflection.AssemblyCopyright("Copyright (c) 2026 n1r0ntv")]
[assembly: System.Reflection.AssemblyVersion("1.0.0.0")]
[assembly: System.Reflection.AssemblyFileVersion("1.0.0.0")]

static class NStudioLauncher
{
    // " v1.0.2", read from dist\version.json so an update never needs a new NStudio.exe for it. Empty if unreadable.
    public static string Version = ReadVersion();
    static string ReadVersion()
    {
        try
        {
            var m = Regex.Match(File.ReadAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "dist", "version.json")), "\"version\"\\s*:\\s*\"v?([0-9][0-9.]{0,14})\"");
            return m.Success ? " v" + Regex.Replace(m.Groups[1].Value, @"(\.\d+)\.0$", "$1") : "";
        }
        catch { return ""; }
    }
    // After an update: read the new number and redraw the side picture with it.
    public static void RefreshVersion() { Version = ReadVersion(); side = null; SyncInstalledVersion(AppDomain.CurrentDomain.BaseDirectory); }

    const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\NStudio";
    // True for the real install (the one in Installed apps), false for a test copy.
    static bool IsInstalled(string root)
    {
        try
        {
            using (var k = Registry.CurrentUser.OpenSubKey(UninstallKey))
            {
                var loc = k == null ? null : k.GetValue("InstallLocation") as string;
                return loc != null && string.Equals(Path.GetFullPath(loc).TrimEnd('\\'), Path.GetFullPath(root).TrimEnd('\\'), StringComparison.OrdinalIgnoreCase);
            }
        }
        catch { return false; }
    }
    // Installed apps shows the version NStudio is on now, not the one the setup file came with.
    static void SyncInstalledVersion(string root)
    {
        string now = Version.Trim().TrimStart('v');
        if (now.Length == 0 || !IsInstalled(root)) return;
        try
        {
            using (var k = Registry.CurrentUser.OpenSubKey(UninstallKey, true))
                if (k != null && (k.GetValue("DisplayVersion") as string) != now) k.SetValue("DisplayVersion", now);
        }
        catch { }
    }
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
        if (args.Length > 0 && args[0] == "--uninstall") { Uninstall(root, Array.IndexOf(args, "/S") > 0, Array.IndexOf(args, "/wipe") > 0); return; }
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
                if (ShowRunningWindow()) return;
                if (ServerUp(DefaultUrl))
                {
                    OpenApp(DefaultUrl);
                    for (int i = 0; i < 20 && Taskbar.TagWindows() == 0; i++) Thread.Sleep(500);
                }
                else MessageBox.Show("NStudio is still starting. It will open in a moment.", "NStudio");
                return;
            }
            // The previous NStudio.exe may still be closing for a few moments after an update.
            new Thread(() => { for (int i = 0; i < 20; i++) { if (RemoveOldFiles(root)) break; Thread.Sleep(1000); } }) { IsBackground = true }.Start();
            SyncInstalledVersion(root);
            Application.Run(new StartForm(root));
        }
        if (Relaunch) try { Process.Start(Application.ExecutablePath); } catch { }
    }

    public static bool Relaunch;

    // Files left by an update (the previous NStudio.exe and window files were renamed to .old while running).
    static bool RemoveOldFiles(string root)
    {
        bool all = true;
        try
        {
            var files = new System.Collections.Generic.List<string>(Directory.GetFiles(root, "*.old"));
            var rt = Path.Combine(root, "runtimes");
            if (Directory.Exists(rt)) files.AddRange(Directory.GetFiles(rt, "*.old", SearchOption.AllDirectories));
            foreach (var f in files) try { File.Delete(f); } catch { all = false; }
        }
        catch { }
        return all;
    }

    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
    // Another NStudio is already open in its own window: bring that window to the front.
    static bool ShowRunningWindow()
    {
        int me = Process.GetCurrentProcess().Id;
        foreach (var p in Process.GetProcessesByName(Path.GetFileNameWithoutExtension(Application.ExecutablePath)))
        {
            try
            {
                if (p.Id == me || p.MainWindowHandle == IntPtr.Zero || !p.MainWindowTitle.StartsWith("NStudio")) continue;
                ShowWindow(p.MainWindowHandle, 9); SetForegroundWindow(p.MainWindowHandle); return true;
            }
            catch { }
        }
        return false;
    }

    // The round NStudio icon in every size (title bar, taskbar, Alt+Tab), the same one the exe has.
    static Icon logoIcon;
    public static Icon AppIcon()
    {
        if (logoIcon != null) return logoIcon;
        try
        {
            var s = System.Reflection.Assembly.GetExecutingAssembly().GetManifestResourceStream("nstudio.ico");
            if (s != null) return logoIcon = new Icon(s);
        }
        catch { }
        try { return Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { return SystemIcons.Application; }
    }

    // Dark title bar matching the editor's top bar (Windows 10 20H1+: dark mode; Windows 11: exact colour).
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);
    public static void DarkTitleBar(IntPtr hwnd)
    {
        int on = 1, caption = 0x1C1C1C /* the editor's top bar, #1C1C1C */, text = 0xF3EEE9 /* #E9EEF3 */, border = 0x1C1C1C;
        try { if (DwmSetWindowAttribute(hwnd, 20, ref on, 4) != 0) DwmSetWindowAttribute(hwnd, 19, ref on, 4); } catch { }
        try { DwmSetWindowAttribute(hwnd, 35, ref caption, 4); DwmSetWindowAttribute(hwnd, 36, ref text, 4); DwmSetWindowAttribute(hwnd, 34, ref border, 4); } catch { }
    }

    public static bool ServerUp(string url)
    {
        try
        {
            int port = new Uri(url).Port; bool listening = false;
            foreach (var ep in System.Net.NetworkInformation.IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners()) if (ep.Port == port) { listening = true; break; }
            if (!listening) return false;
            var req = (HttpWebRequest)WebRequest.Create(url + "version.json");
            req.Timeout = 1200; req.Proxy = null;
            using (var res = (HttpWebResponse)req.GetResponse())
            using (var r = new StreamReader(res.GetResponseStream()))
                return res.StatusCode == HttpStatusCode.OK && r.ReadToEnd().Contains("version");
        }
        catch { return false; }
    }

    static Bitmap side;
    public static void DrawSide(Graphics target)
    {
        if (side == null)
        {
            // The setup's side picture (build-installer.ps1 draws it at 656 x 1256), at the same place and size.
            var logo = Ui.Logo(); var r = new Rectangle(0, 0, 192, 368); var bmp = new Bitmap(192, 368);
            using (var g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias; g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                using (var b = new LinearGradientBrush(r, Color.FromArgb(8, 48, 54), Color.FromArgb(10, 12, 15), 90f)) g.FillRectangle(b, r);
                if (logo != null) using (var clip = Ui.Round(new Rectangle(35, 73, 123, 123), 20)) { g.SetClip(clip); g.DrawImage(logo, 35, 73, 123, 123); g.ResetClip(); }
                const TextFormatFlags mid = TextFormatFlags.HorizontalCenter;
                using (var f = new Font("Segoe UI", 22f, FontStyle.Bold, GraphicsUnit.Pixel)) TextRenderer.DrawText(g, "NStudio", f, new Rectangle(0, 211, 192, 30), Color.FromArgb(240, 244, 248), mid);
                using (var f = new Font("Segoe UI", 11f, FontStyle.Regular, GraphicsUnit.Pixel)) TextRenderer.DrawText(g, (Version.Length > 0 ? Version.Trim() + "  \u00b7  " : "") + "MADE BY n1r0ntv", f, new Rectangle(0, 242, 192, 18), Color.FromArgb(120, 214, 208), mid);
                using (var f = new Font("Segoe UI", 11f, FontStyle.Italic, GraphicsUnit.Pixel)) TextRenderer.DrawText(g, WizardForm.Motto, f, new Rectangle(0, 261, 192, 18), Color.FromArgb(200, 214, 224), mid);
            }
            side = bmp;
        }
        target.DrawImageUnscaled(side, 0, 0);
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

    static void Uninstall(string root, bool quiet, bool wipeProjects)
    {
        if (!quiet) { Application.Run(new UninstallForm(root)); return; }
        Remove(root, wipeProjects, null);
        DeleteFolderAfterExit(root);
    }

    // Removes NStudio and every trace of it. say(message, percent) reports progress (may be null).
    public static void Remove(string root, bool wipeProjects, Action<string, int> say)
    {
        if (say == null) say = delegate { };
        string mine = Path.GetFullPath(root).TrimEnd('\\');
        // Only the real install (the one in Apps & features) removes shared traces, never a test copy.
        bool owns = IsInstalled(root);

        if (wipeProjects && owns) { say("Deleting your NStudio projects and settings...", 10); WipeBrowserData(root, Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)); }
        say("Closing NStudio...", 30);
        StopEverything(mine);

        if (owns)
        {
            say("Removing shortcuts...", 50);
            var links = new System.Collections.Generic.List<string> {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "NStudio.lnk"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "NStudio.lnk") };
            string pins = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), @"Microsoft\Internet Explorer\Quick Launch");
            try { if (Directory.Exists(pins)) links.AddRange(Directory.GetFiles(pins, "*NStudio*.lnk", SearchOption.AllDirectories)); } catch { }
            foreach (var lnk in links) { try { if (File.Exists(lnk)) File.Delete(lnk); } catch { } }
            say("Removing NStudio from Installed apps...", 62);
            try { Registry.CurrentUser.DeleteSubKeyTree(UninstallKey, false); } catch { }
            say("Removing settings, saved account key and temporary files...", 74);
            // Settings and the account key go; the app window's data (your projects) only when asked.
            string data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "NStudio");
            try
            {
                if (wipeProjects)
                    // The window's own processes can hold these files for a moment after NStudio closes.
                    for (int i = 0; i < 12 && Directory.Exists(data); i++) { try { Directory.Delete(data, true); } catch { Thread.Sleep(500); } }
                else if (Directory.Exists(data))
                {
                    foreach (var d in Directory.GetDirectories(data)) if (!string.Equals(Path.GetFileName(d), "WebView2", StringComparison.OrdinalIgnoreCase)) try { Directory.Delete(d, true); } catch { }
                    foreach (var f in Directory.GetFiles(data)) try { File.Delete(f); } catch { }
                }
            }
            catch { }
            string tmp = Path.GetTempPath();
            foreach (var pattern in new[] { "nstudio-*", "kick-direct-*", "kick-source-*" })
            {
                try { foreach (var d in Directory.GetDirectories(tmp, pattern)) try { Directory.Delete(d, true); } catch { } } catch { }
                try { foreach (var f in Directory.GetFiles(tmp, pattern)) try { File.Delete(f); } catch { } } catch { }
            }
        }
        say("Removing program files, tools and AI models...", 86);
        // Everything except the running NStudio.exe can go now; the folder itself goes after exit.
        try
        {
            foreach (var d in Directory.GetDirectories(mine)) try { Directory.Delete(d, true); } catch { }
            string self = Path.GetFullPath(Application.ExecutablePath);
            foreach (var f in Directory.GetFiles(mine)) if (!string.Equals(Path.GetFullPath(f), self, StringComparison.OrdinalIgnoreCase)) try { File.Delete(f); } catch { }
        }
        catch { }
        say("Done", 100);
    }

    // The running exe cannot delete itself, so a short-lived cmd removes the folder after we exit,
    // retrying for a while in case a file is still in use.
    public static void DeleteFolderAfterExit(string root)
    {
        string mine = Path.GetFullPath(root).TrimEnd('\\');
        var psi = new ProcessStartInfo("cmd.exe", "/c for /l %i in (1,1,15) do (ping 127.0.0.1 -n 2 >nul & rmdir /s /q \"" + mine + "\" 2>nul & if not exist \"" + mine + "\" exit)")
        { CreateNoWindow = true, UseShellExecute = false, WorkingDirectory = Path.GetTempPath() };
        Process.Start(psi);
    }
    // Stops every program running from the NStudio folder (engine, tools, other launchers).
    static void StopEverything(string mine)
    {
        int self = Process.GetCurrentProcess().Id;
        foreach (var p in Process.GetProcesses())
        {
            try
            {
                if (p.Id == self) continue;
                string file = p.MainModule.FileName;
                if (file.StartsWith(mine + "\\", StringComparison.OrdinalIgnoreCase)) { p.Kill(); p.WaitForExit(3000); }
            }
            catch { }
        }
    }

    // NStudio's own window keeps projects in its data folder, which Remove deletes. Copies from a browser
    // (old versions, or PCs without WebView2) are deleted here too, without opening anything.
    static void WipeBrowserData(string root, string local)
    {
        bool left = false;
        foreach (var browser in new[] { @"Google\Chrome\User Data", @"Microsoft\Edge\User Data" })
            try
            {
                foreach (var profile in Directory.GetDirectories(Path.Combine(local, browser)))
                {
                    var db = Path.Combine(profile, "IndexedDB");
                    if (!Directory.Exists(db)) continue;
                    foreach (var d in Directory.GetDirectories(db, "http_localhost_8765.*")) try { Directory.Delete(d, true); } catch { left = true; }
                }
            }
            catch { }
        // Only when the projects really live in a browser that is open right now: its own page has to clear them.
        if (!left || AppForm.Available()) return;
        Process engine = null;
        try
        {
            if (!ServerUp(DefaultUrl))
            {
                string py = Path.Combine(root, @".nstudio-python\python.exe");
                var psi = new ProcessStartInfo(File.Exists(py) ? py : "python", "local_server.py")
                { WorkingDirectory = root, UseShellExecute = false, CreateNoWindow = true };
                psi.EnvironmentVariables["CLIP_STUDIO_NO_BROWSER"] = "1";
                engine = Process.Start(psi);
                for (int i = 0; i < 40 && !ServerUp(DefaultUrl); i++) Thread.Sleep(500);
            }
            if (!ServerUp(DefaultUrl)) return;
            OpenApp(DefaultUrl + "wipe.html?uninstall=1");
            for (int i = 0; i < 30 && !Taskbar.WindowTitled("NStudio data removed"); i++) Thread.Sleep(500);
            Thread.Sleep(1500);
        }
        catch { }
        finally { if (engine != null) KillTree(engine.Id); }
    }}

// "Starting NStudio": same window, picture and buttons as NStudio Setup and the uninstaller.
class StartForm : Form
{
    [DllImport("uxtheme.dll", CharSet = CharSet.Unicode)] static extern int SetWindowTheme(IntPtr h, string app, string ids);
    static readonly Color Bg = Color.FromArgb(15, 17, 21);
    readonly string root;
    readonly Label status = new Label(), heading = new Label(), hint = new Label();
    readonly SlimBar bar = new SlimBar();
    readonly TextBox log = new TextBox();
    readonly SetupButton details = new SetupButton(), cancel = new SetupButton();
    readonly NotifyIcon tray = new NotifyIcon();
    readonly System.Windows.Forms.Timer poll = new System.Windows.Forms.Timer(), flush = new System.Windows.Forms.Timer();
    readonly System.Text.StringBuilder pending = new System.Text.StringBuilder();
    string nextStatus;
    Process engine;
    volatile string url = "http://localhost:8765/";
    volatile bool ready;
    volatile bool opened, quitting, failed;

    public StartForm(string root)
    {
        this.root = root;
        Text = "NStudio" + NStudioLauncher.Version; Icon = NStudioLauncher.AppIcon();
        AutoScaleMode = AutoScaleMode.None; Font = new Font("Segoe UI", 9f); ForeColor = Color.White; BackColor = Bg; DoubleBuffered = true;
        FormBorderStyle = FormBorderStyle.FixedSingle; MaximizeBox = false; StartPosition = FormStartPosition.CenterScreen; ClientSize = new Size(596, 414);
        HandleCreated += delegate { NStudioLauncher.DarkTitleBar(Handle); };

        Say(heading, "Starting NStudio", 201, 16, 386, 30); heading.Font = new Font("Segoe UI", 13.5f, FontStyle.Bold);
        Say(status, "Getting things ready...", 202, 67, 380, 36);
        bar.SetBounds(205, 108, 374, 8); bar.Busy = true;
        Say(hint, "NStudio opens by itself when it is ready.", 202, 130, 380, 36); hint.ForeColor = Color.FromArgb(160, 166, 174);
        log.Multiline = true; log.ReadOnly = true; log.ScrollBars = ScrollBars.Vertical; log.Visible = false; log.BorderStyle = BorderStyle.None; log.TabStop = false;
        log.BackColor = Color.FromArgb(10, 12, 15); log.ForeColor = Color.FromArgb(170, 180, 192); log.Font = new Font("Consolas", 8.5f);
        log.SetBounds(205, 130, 374, 232);
        log.HandleCreated += delegate { try { SetWindowTheme(log.Handle, "DarkMode_Explorer", null); } catch { } };
        details.Text = "Show details"; details.SetBounds(394, 381, 108, 24); details.Click += delegate { ShowLog(!log.Visible); };
        cancel.Text = "Cancel"; cancel.Location = new Point(510, 381); cancel.Click += delegate { Close(); };
        CancelButton = cancel;
        Controls.AddRange(new Control[] { heading, status, bar, hint, log, details, cancel });
        ActiveControl = cancel;

        var menu = new ContextMenuStrip();
        menu.Items.Add("Open NStudio", null, delegate { NStudioLauncher.OpenApp(url); });
        menu.Items.Add("Quit NStudio", null, delegate { Quit(); });
        tray.Icon = Icon; tray.Text = "NStudio" + NStudioLauncher.Version; tray.ContextMenuStrip = menu;
        tray.DoubleClick += delegate { NStudioLauncher.OpenApp(url); };

        poll.Interval = 200; poll.Tick += delegate { Check(); if (opened && tray.Visible) Taskbar.TagWindows(); };
        flush.Interval = 120; flush.Tick += delegate { Flush(); }; flush.Start();
        Shown += delegate { StartEngine(); };
    }

    void Say(Label l, string text, int x, int y, int w, int h)
    {
        l.Text = text; l.ForeColor = Color.White; l.BackColor = Bg; l.AutoSize = false; l.SetBounds(x, y, w, h);
    }

    void ShowLog(bool show)
    {
        log.Visible = show; hint.Visible = !show; details.Text = show ? "Hide details" : "Show details";
        if (show) { log.SelectionStart = log.TextLength; log.ScrollToCaret(); }
    }

    protected override void OnPaint(PaintEventArgs e) { NStudioLauncher.DrawSide(e.Graphics); }

    // Plain-English status from the engine's output; the raw lines stay in "Show details".
    static string Friendly(string t)
    {
        string l = t.ToLowerInvariant();
        if (l.Contains("nstudio: http")) return "Opening NStudio...";
        if (l.Contains("app update found") || l.Contains("installed v") || l.Contains("restarting nstudio")) return "Updating NStudio...";
        if (l.Contains("app update") || l.Contains("for updates")) return "Checking for updates...";
        if (l.Contains("skipped") || l.Contains("up to date") || l.Contains("already") || l.Contains("latest compatible") || l.Contains("not installed") || l.Contains("installed and verified") || l.Contains("ai clips tools")) return "Checking tools...";
        if (l.Contains("installing") || l.Contains("downloading") || l.Contains("required. install")) return "Setting up tools. The first start can take a few minutes...";
        if (l.Contains("python") || l.Contains("ffmpeg") || l.Contains("tool")) return "Checking tools...";
        return null;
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
            new Thread(Watch) { IsBackground = true }.Start();
        }
        catch (Exception ex) { Fail("NStudio could not start: " + ex.Message); }
    }

    void Line(string text)
    {
        if (text == null) return;
        if (text.Contains("NSTUDIO-RELAUNCH"))
        {
            // The update replaced NStudio.exe: start the new one once this one has closed.
            NStudioLauncher.Relaunch = true;
            try { BeginInvoke((MethodInvoker)delegate { status.Text = "Updating NStudio..."; Quit(); }); } catch { }
            return;
        }
        if (text.Contains("Installed v"))
            try { BeginInvoke((MethodInvoker)delegate { NStudioLauncher.RefreshVersion(); Text = tray.Text = "NStudio" + NStudioLauncher.Version; Invalidate(); }); } catch { }
        var m = Regex.Match(text, @"NStudio: (http://localhost:\d+/)");
        if (m.Success) url = m.Groups[1].Value;
        string t = text.Trim(), nice = t.Length > 0 ? Friendly(t) : null;
        lock (pending) { pending.AppendLine(text); if (nice != null) nextStatus = nice; }
    }

    // New lines are shown a few times a second, however fast they arrive.
    void Flush()
    {
        string text, nice;
        lock (pending) { text = pending.ToString(); pending.Length = 0; nice = nextStatus; nextStatus = null; }
        if (text.Length > 0) log.AppendText(text);
        if (nice != null && !opened && !failed && status.Text != nice) status.Text = nice;
    }

    // Asks the engine if it is up from a background thread, so the window never waits for the answer.
    void Watch()
    {
        while (!ready && !quitting && !failed) { if (NStudioLauncher.ServerUp(url)) ready = true; else Thread.Sleep(250); }
    }

    void Check()
    {
        if (opened) { if (engine != null && engine.HasExited && !quitting) { poll.Stop(); tray.Visible = false; Close(); } return; }
        if (ready)
        {
            opened = true; flush.Stop();
            if (AppForm.Available())
            {
                // The editor in NStudio's own window; closing it quits NStudio.
                var app = new AppForm(url);
                app.FormClosed += delegate { Quit(); };
                app.Show();
                Hide();
                return;
            }
            NStudioLauncher.OpenApp(url);
            tray.Visible = true;
            tray.ShowBalloonTip(4000, "NStudio is running", "Close this from the tray icon (Quit NStudio) when you are done.", ToolTipIcon.Info);
            Hide();
            return;
        }
        if (engine != null && engine.HasExited)
        {
            poll.Stop();
            Fail("NStudio stopped while starting. The details below say why. Close this and try again.");
        }
    }

    void Fail(string message)
    {
        Flush(); failed = true; cancel.Text = "Close"; bar.Busy = false; bar.Value = 0; heading.Text = "NStudio couldn't start";
        status.ForeColor = Color.FromArgb(255, 180, 120); status.Text = message;
        if (!log.Visible) ShowLog(true);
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

// Makes NStudio's app window show up on the taskbar as NStudio (its own icon, name and
// pin) instead of being grouped under Google Chrome / Microsoft Edge.
static class Taskbar
{
    const string AppId = "n1r0ntv.NStudio";
    static readonly Guid Fmt = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3");
    static readonly System.Collections.Generic.HashSet<IntPtr> done = new System.Collections.Generic.HashSet<IntPtr>();

    [StructLayout(LayoutKind.Sequential, Pack = 4)] struct PropKey { public Guid fmtid; public uint pid; public PropKey(Guid g, uint p) { fmtid = g; pid = p; } }
    [StructLayout(LayoutKind.Explicit)] struct PropVariant { [FieldOffset(0)] public ushort vt; [FieldOffset(8)] public IntPtr p; [FieldOffset(8)] public long pad; }
    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPropertyStore
    {
        void GetCount(out uint c); void GetAt(uint i, out PropKey k); void GetValue(ref PropKey k, out PropVariant v);
        void SetValue(ref PropKey k, ref PropVariant v); void Commit();
    }
    delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("shell32.dll")] static extern int SHGetPropertyStoreForWindow(IntPtr h, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out IPropertyStore store);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, System.Text.StringBuilder s, int n);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);

    static void Set(IPropertyStore s, uint pid, string value)
    {
        var k = new PropKey(Fmt, pid);
        var v = new PropVariant { vt = 31, p = Marshal.StringToCoTaskMemUni(value) }; // VT_LPWSTR
        try { s.SetValue(ref k, ref v); } finally { Marshal.FreeCoTaskMem(v.p); }
    }

    public static string Log = "";
    static void Try(IPropertyStore s, uint pid, string value)
    {
        try { Set(s, pid, value); Log += "set " + pid + " ok\n"; } catch (Exception e) { Log += "set " + pid + ": " + e.Message + "\n"; }
    }

    public static bool WindowTitled(string text)
    {
        bool hit = false;
        EnumWindows((h, l) => { var sb = new System.Text.StringBuilder(256); GetWindowText(h, sb, 256); if (sb.ToString().StartsWith(text)) { hit = true; return false; } return true; }, IntPtr.Zero);
        return hit;
    }

    // Returns how many NStudio app windows were found (new or already tagged).
    public static int TagWindows()
    {
        int found = 0;
        string exe = Application.ExecutablePath;
        EnumWindows((h, l) =>
        {
            if (!IsWindowVisible(h)) return true;
            var sb = new System.Text.StringBuilder(256); GetWindowText(h, sb, 256);
            string title = sb.ToString();
            // App windows have the page title only; normal browser windows end with the browser's name.
            if (!title.StartsWith("NStudio") || title.Contains("Google Chrome") || title.Contains("Edge")) return true;
            uint pid; GetWindowThreadProcessId(h, out pid);
            string name = "";
            try { name = Process.GetProcessById((int)pid).ProcessName.ToLowerInvariant(); } catch { }
            if (name != "chrome" && name != "msedge") return true;
            found++;
            if (done.Contains(h)) return true;
            try
            {
                var iid = typeof(IPropertyStore).GUID; IPropertyStore s;
                if (SHGetPropertyStoreForWindow(h, ref iid, out s) == 0)
                {
                    Try(s, 5, AppId);                 // AppUserModel.ID: its own taskbar button
                    Try(s, 2, "\"" + exe + "\"");   // RelaunchCommand: pinning starts NStudio.exe
                    Try(s, 4, "NStudio");            // RelaunchDisplayNameResource
                    Try(s, 3, exe + ",0");            // RelaunchIconResource
                    s.Commit();
                    Marshal.ReleaseComObject(s);
                    done.Add(h);
                }
            }
            catch (Exception e) { Log += "store: " + e.Message + "\n"; }
            return true;
        }, IntPtr.Zero);
        if (Environment.GetEnvironmentVariable("NSTUDIO_TASKBAR_LOG") == "1") try { File.AppendAllText(Path.Combine(Path.GetTempPath(), "nstudio-taskbar.log"), Log); } catch { }
        return found;
    }
}

// Same buttons as NStudio Setup: small, flat, thin border; the main one is blue.
class SetupButton : Button
{
    public bool Main; bool over;
    public SetupButton() { SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer, true); Size = new Size(76, 24); Font = new Font("Segoe UI", 9f); }
    protected override void OnMouseEnter(EventArgs e) { over = true; Invalidate(); base.OnMouseEnter(e); }
    protected override void OnMouseLeave(EventArgs e) { over = false; Invalidate(); base.OnMouseLeave(e); }
    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics; g.SmoothingMode = SmoothingMode.AntiAlias; g.Clear(Parent.BackColor);
        bool main = Main && Enabled;
        Color fill = main ? (over ? Color.FromArgb(33, 72, 92) : Color.FromArgb(25, 55, 71)) : over && Enabled ? Color.FromArgb(56, 56, 56) : Color.FromArgb(43, 43, 43);
        using (var p = Ui.Round(new Rectangle(0, 0, Width - 1, Height - 1), 4))
        using (var b = new SolidBrush(fill)) using (var pen = new Pen(main || Focused ? Color.FromArgb(60, 140, 190) : Color.FromArgb(62, 62, 62)))
        { g.FillPath(b, p); g.DrawPath(pen, p); }
        TextRenderer.DrawText(g, Text, Font, ClientRectangle, Enabled ? Color.White : Color.FromArgb(120, 120, 120), TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | (ShowKeyboardCues ? 0 : TextFormatFlags.HidePrefix));
    }
}

// Same check box as NStudio Setup.
class SetupCheck : CheckBox
{
    public SetupCheck() { SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer, true); Font = new Font("Segoe UI", 9f); }
    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics; g.Clear(Parent.BackColor); g.SmoothingMode = SmoothingMode.AntiAlias;
        var box = new Rectangle(0, (Height - 13) / 2, 13, 13);
        using (var p = Ui.Round(box, 3))
        {
            using (var b = new SolidBrush(Checked ? Color.FromArgb(76, 194, 255) : Color.FromArgb(32, 34, 38))) g.FillPath(b, p);
            using (var pen = new Pen(Checked ? Color.FromArgb(76, 194, 255) : Color.FromArgb(150, 150, 150))) g.DrawPath(pen, p);
        }
        if (Checked) using (var pen = new Pen(Color.Black, 1.6f)) g.DrawLines(pen, new[] { new PointF(box.X + 3, box.Y + 6.5f), new PointF(box.X + 5.5f, box.Y + 9.5f), new PointF(box.X + 10, box.Y + 4) });
        TextRenderer.DrawText(g, Text, Font, new Rectangle(18, 0, Width - 18, Height), Color.White, TextFormatFlags.VerticalCenter | TextFormatFlags.Left);
        if (Focused && ShowFocusCues) ControlPaint.DrawFocusRectangle(g, new Rectangle(17, 1, Width - 18, Height - 2));
    }
}

// "Uninstall NStudio": same window, pages, picture and buttons as NStudio Setup.
class UninstallForm : Form
{
    static readonly Color Bg = Color.FromArgb(15, 17, 21);
    readonly string root;
    readonly SetupCheck wipe = new SetupCheck();
    readonly SlimBar bar = new SlimBar();
    readonly Label status = new Label();
    readonly Panel page = new Panel();
    readonly SetupButton next = new SetupButton { Main = true }, cancel = new SetupButton();
    readonly Image logo = Ui.Logo();
    int step; bool removing, done;

    public UninstallForm(string root)
    {
        this.root = root;
        Text = "Uninstall NStudio"; Icon = NStudioLauncher.AppIcon();
        AutoScaleMode = AutoScaleMode.None; Font = new Font("Segoe UI", 9f); ForeColor = Color.White; BackColor = Bg; DoubleBuffered = true;
        FormBorderStyle = FormBorderStyle.FixedSingle; MaximizeBox = false; StartPosition = FormStartPosition.CenterScreen; ClientSize = new Size(596, 414);
        HandleCreated += delegate { NStudioLauncher.DarkTitleBar(Handle); };
        page.SetBounds(192, 0, 404, 368); page.BackColor = Bg;
        next.Location = new Point(426, 381); cancel.Location = new Point(510, 381); cancel.Text = "Cancel";
        wipe.Text = "Also delete my projects and editor settings"; wipe.Size = new Size(380, 20);
        next.Click += delegate { if (done) Close(); else if (step == 0) Start(); };
        cancel.Click += delegate { Close(); };
        AcceptButton = next; CancelButton = cancel;
        Controls.AddRange(new Control[] { page, next, cancel });
        FormClosing += (o, e) => { if (removing) { e.Cancel = true; MessageBox.Show(this, "Please wait until NStudio has been removed.", "Uninstall NStudio", MessageBoxButtons.OK, MessageBoxIcon.Information); } };
        FormClosed += delegate { if (done) NStudioLauncher.DeleteFolderAfterExit(root); };
        GoTo(0);
    }

    Label Say(string text, int x, int y, int w, int h, Font f)
    {
        var l = new Label { Text = text, Font = f, ForeColor = Color.White, BackColor = Bg, AutoSize = false, Bounds = new Rectangle(x, y, w, h) };
        page.Controls.Add(l); return l;
    }

    void GoTo(int n)
    {
        step = n; page.Controls.Clear();
        // Middle page has no side picture, only the small logo, like the setup's inner pages.
        page.Bounds = n == 1 ? new Rectangle(0, 0, 536, 368) : new Rectangle(192, 0, 404, 368);
        var big = new Font("Segoe UI", 13.5f, FontStyle.Bold);
        if (n == 0)
        {
            Say("Uninstall NStudio", 9, 16, 386, 30, big);
            Say("This will remove NStudio" + NStudioLauncher.Version + " from your computer.\n\n\u2022  The NStudio program, its tools and AI models\n\u2022  Desktop and Start menu shortcuts, taskbar pins\n\u2022  Settings, saved account key and temporary files\n\nClose any open NStudio windows before you continue.", 10, 67, 386, 122, Font);
            wipe.Location = new Point(13, 200); page.Controls.Add(wipe);
            Say("Leave this unticked to keep your projects in case you install NStudio again. Deleted projects cannot be recovered.", 28, 222, 362, 36, Font).ForeColor = Color.FromArgb(160, 166, 174);
            Say("Click Uninstall to continue, or Cancel to keep NStudio.", 10, 272, 386, 20, Font);
            next.Text = "Uninstall";
        }
        else if (n == 1)
        {
            Say("Removing NStudio", 28, 8, 480, 17, new Font("Segoe UI", 9f, FontStyle.Bold));
            Say("Please wait while NStudio is removed from your computer.", 45, 26, 460, 18, Font);
            status.SetBounds(37, 72, 490, 20); status.ForeColor = Color.White; status.BackColor = Bg; status.Font = Font; status.Text = "Getting ready..."; page.Controls.Add(status);
            bar.SetBounds(40, 96, 490, 8); bar.Busy = true; bar.Value = 0; page.Controls.Add(bar);
            next.Visible = false; cancel.Enabled = false;
        }
        else
        {
            Say("NStudio has been removed", 9, 16, 386, 30, big);
            Say("NStudio and everything it added to this PC have been removed" + (wipe.Checked ? ", including your projects." : ". Your projects are kept in case you install it again.") + "\n\nYou can install NStudio again any time from GitHub.\n\nClick Finish to close this window.", 10, 67, 386, 110, Font);
            var kofi = new LinkLabel { Text = "Support NStudio on Ko-fi", AutoSize = true, LinkColor = Color.FromArgb(76, 194, 255), ActiveLinkColor = Color.White, BackColor = Bg, Location = new Point(10, 186) };
            kofi.LinkClicked += delegate { try { Process.Start("https://ko-fi.com/n1r0ntv"); } catch { } };
            page.Controls.Add(kofi);
            next.Text = "Finish"; next.Location = new Point(510, 381); next.Visible = true; cancel.Visible = false; next.Focus();
        }
        Invalidate(true); Update();
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics; g.SmoothingMode = SmoothingMode.AntiAlias; g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        if (step == 1)
        {
            if (logo != null) using (var clip = Ui.Round(new Rectangle(538, 0, 58, 58), 10)) { g.SetClip(clip); g.DrawImage(logo, 538, 0, 58, 58); g.ResetClip(); }
            return;
        }
        NStudioLauncher.DrawSide(g);
    }

    void Start()
    {
        removing = true; bool wipeAll = wipe.Checked; GoTo(1);
        var t = new System.Threading.Thread(() =>
        {
            try
            {
                NStudioLauncher.Remove(root, wipeAll, (msg, pct) => BeginInvoke((MethodInvoker)delegate { status.Text = msg; bar.Busy = pct < 100; bar.Value = pct; }));
            }
            catch (Exception ex) { BeginInvoke((MethodInvoker)delegate { status.Text = ex.Message; }); }
            System.Threading.Thread.Sleep(400);
            BeginInvoke((MethodInvoker)delegate { removing = false; done = true; GoTo(2); });
        });
        t.IsBackground = true; t.Start();
    }
}

// NStudio's own app window: the editor runs inside Microsoft WebView2 (built into Windows 10/11),
// so people do not need Chrome and browser extensions never touch it.
class AppForm : Form
{
    readonly Microsoft.Web.WebView2.WinForms.WebView2 web = new Microsoft.Web.WebView2.WinForms.WebView2();
    readonly string url;
    FormWindowState before = FormWindowState.Maximized;

    // Throwaway caches the window builds up (web cache, compiled scripts, GPU shaders, crash dumps).
    // Projects, settings and saved logins (IndexedDB, Local Storage, cookies) are never touched.
    static void CleanCaches()
    {
        var web = Path.Combine(DataFolder, "EBWebView");
        foreach (var rel in new[] { @"Default\Cache", @"Default\Code Cache", @"Default\GPUCache", @"Default\DawnGraphiteCache", @"Default\DawnWebGPUCache",
                                    "GrShaderCache", "ShaderCache", "GraphiteDawnCache", @"Crashpad\reports" })
            try { var d = Path.Combine(web, rel); if (Directory.Exists(d)) Directory.Delete(d, true); } catch { }
    }
    public static string DataFolder { get { return Environment.GetEnvironmentVariable("NSTUDIO_WEBVIEW_DATA") ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "NStudio", "WebView2"); } }

    public static bool Available()
    {
        try { return !string.IsNullOrEmpty(Microsoft.Web.WebView2.Core.CoreWebView2Environment.GetAvailableBrowserVersionString()); }
        catch { return false; }
    }

    public AppForm(string url)
    {
        this.url = url;
        Text = "NStudio" + NStudioLauncher.Version + " \u00b7 " + NStudioLauncher.Credit;
        Icon = NStudioLauncher.AppIcon();
        BackColor = Color.FromArgb(9, 11, 15);
        HandleCreated += delegate { NStudioLauncher.DarkTitleBar(Handle); };
        StartPosition = FormStartPosition.CenterScreen;
        var area = Screen.PrimaryScreen.WorkingArea;
        Size = new Size(Math.Min(1500, area.Width), Math.Min(940, area.Height));
        MinimumSize = new Size(1000, 640);
        WindowState = FormWindowState.Maximized;
        web.Dock = DockStyle.Fill; web.DefaultBackgroundColor = BackColor;
        Controls.Add(web);
        Load += async delegate
        {
            try
            {
                CleanCaches();
                // A small web cache: NStudio's pages come from this PC, so a big one only fills the disk.
                var options = new Microsoft.Web.WebView2.Core.CoreWebView2EnvironmentOptions("--disk-cache-size=33554432");
                var env = await Microsoft.Web.WebView2.Core.CoreWebView2Environment.CreateAsync(null, DataFolder, options);
                await web.EnsureCoreWebView2Async(env);
                var core = web.CoreWebView2;
                core.Settings.IsStatusBarEnabled = false;
                core.Settings.AreDevToolsEnabled = false;
                core.Settings.IsZoomControlEnabled = false;
                // Links to other sites (Ko-fi, Watch source, Kick...) open in the person's normal browser.
                core.NewWindowRequested += (s, e) => { if (!IsOwn(e.Uri)) { e.Handled = true; OpenOutside(e.Uri); } };
                core.NavigationStarting += (s, e) =>
                {
                    if (IsOwn(e.Uri) || e.Uri.StartsWith("blob:") || e.Uri.StartsWith("data:") || e.Uri.StartsWith("about:")) return;
                    e.Cancel = true; OpenOutside(e.Uri);
                };
                core.DocumentTitleChanged += delegate { var title = core.DocumentTitle; if (!string.IsNullOrEmpty(title) && !title.StartsWith("http") && !title.StartsWith("localhost")) Text = title; };
                core.ContainsFullScreenElementChanged += delegate
                {
                    if (core.ContainsFullScreenElement) { before = WindowState; FormBorderStyle = FormBorderStyle.None; WindowState = FormWindowState.Normal; WindowState = FormWindowState.Maximized; }
                    else { FormBorderStyle = FormBorderStyle.Sizable; WindowState = before; }
                };
                core.Navigate(url);
            }
            catch (Exception ex)
            {
                MessageBox.Show(this, "NStudio's window could not start (" + ex.Message + "). NStudio will open in a backup window instead.", "NStudio", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                NStudioLauncher.OpenApp(url);
            }
        };
    }

    static bool IsOwn(string uri)
    {
        return uri.StartsWith("http://localhost:", StringComparison.OrdinalIgnoreCase) || uri.StartsWith("http://127.0.0.1:", StringComparison.OrdinalIgnoreCase);
    }

    static void OpenOutside(string uri)
    {
        if (!(uri.StartsWith("https://", StringComparison.OrdinalIgnoreCase) || uri.StartsWith("http://", StringComparison.OrdinalIgnoreCase))) return;
        try { Process.Start(uri); } catch { }
    }
}
