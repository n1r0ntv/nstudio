// NStudio-Setup.exe - installs NStudio for the current Windows user (no admin needed).
// The app files are a ZIP appended to the end of this exe, followed by an
// 8-byte length and the marker "NSTUDIOZ" (see build-installer.ps1).
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

static class NStudioSetup
{
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [STAThread]
    static int Main(string[] args)
    {
        try { SetProcessDPIAware(); } catch { }
        Application.EnableVisualStyles();
        if (args.Length > 0 && args[0] == "/S")
        {
            // Silent install for testing: NStudio-Setup.exe /S [folder]
            string dir = args.Length > 1 ? args[1] : SetupForm.DefaultDir();
            // A custom folder is a test copy: no shortcuts or Apps entry, so it never replaces the real install's.
            bool real = args.Length < 2 || string.Equals(Path.GetFullPath(dir).TrimEnd('\\'), Path.GetFullPath(SetupForm.DefaultDir()).TrimEnd('\\'), StringComparison.OrdinalIgnoreCase);
            try { SetupForm.Install(dir, true, null, real); return 0; }
            catch (Exception ex) { Console.Error.WriteLine(ex.Message); return 1; }
        }
        Application.Run(new SetupForm());
        return 0;
    }
}

class SetupForm : Form
{
    readonly Label status = new Label();
    readonly ProgressBar bar = new ProgressBar();
    readonly CheckBox desktop = new CheckBox();
    readonly Button go = new Button();
    readonly string dir = DefaultDir();
    bool done;

    public static string DefaultDir()
    {
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "NStudio");
    }

    public SetupForm()
    {
        Text = "Install NStudio";
        try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
        FormBorderStyle = FormBorderStyle.FixedSingle; MaximizeBox = false; StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(20, 24, 29); ForeColor = Color.FromArgb(233, 238, 243);
        Font = new Font("Segoe UI", 10f); ClientSize = new Size(480, 300);
        var title = new Label { Text = "NStudio", Font = new Font("Segoe UI Semibold", 22f), AutoSize = true, Location = new Point(24, 16) };
        var by = new Label { Text = "v1.0 · MADE BY n1r0ntv", ForeColor = Color.FromArgb(83, 227, 209), AutoSize = true, Location = new Point(28, 62) };
        var info = new Label
        {
            Text = "Video editor for clips, gameplay and streams.\n\nInstalls to: " + dir +
                   "\nEverything is included: Python, FFmpeg, yt-dlp and the AI caption models.",
            AutoSize = false, Location = new Point(26, 96), Size = new Size(430, 96), ForeColor = Color.FromArgb(185, 195, 205)
        };
        desktop.Text = "Add a desktop shortcut"; desktop.Checked = true; desktop.AutoSize = true; desktop.Location = new Point(28, 196);
        bar.Location = new Point(26, 228); bar.Size = new Size(428, 8); bar.Visible = false;
        status.AutoSize = false; status.Location = new Point(26, 240); status.Size = new Size(300, 44); status.ForeColor = Color.FromArgb(170, 180, 191);
        status.Text = "Licences: THIRD-PARTY-NOTICES.md in the install folder.";
        go.Text = "Install"; go.Location = new Point(334, 248); go.Size = new Size(120, 36);
        go.FlatStyle = FlatStyle.Flat; go.BackColor = Color.FromArgb(0, 183, 196); go.ForeColor = Color.White; go.FlatAppearance.BorderSize = 0;
        go.Click += delegate { if (done) { Open(); Close(); } else Start(); };
        Controls.AddRange(new Control[] { title, by, info, desktop, bar, status, go });
    }

    void Start()
    {
        go.Enabled = false; desktop.Enabled = false; bar.Visible = true; bar.Style = ProgressBarStyle.Marquee;
        status.Text = "Installing...";
        bool wantDesktop = desktop.Checked;
        var t = new Thread(() =>
        {
            string error = null;
            try { Install(dir, wantDesktop, s => BeginInvoke((MethodInvoker)delegate { status.Text = s; })); }
            catch (Exception ex) { error = ex.Message; }
            BeginInvoke((MethodInvoker)delegate
            {
                bar.Style = ProgressBarStyle.Continuous; bar.Value = error == null ? 100 : 0; go.Enabled = true;
                if (error == null) { done = true; status.Text = "NStudio is installed."; go.Text = "Open NStudio"; }
                else { status.ForeColor = Color.FromArgb(255, 180, 120); status.Text = error; go.Text = "Try again"; desktop.Enabled = true; }
            });
        });
        t.IsBackground = true; t.Start();
    }

    void Open()
    {
        try { Process.Start(new ProcessStartInfo(Path.Combine(dir, "NStudio.exe")) { WorkingDirectory = dir }); } catch { }
    }

    public static void Install(string dir, bool desktopShortcut, Action<string> say, bool register = true)
    {
        if (say == null) say = delegate { };
        string self = Assembly.GetExecutingAssembly().Location;
        string zipPath = Path.Combine(Path.GetTempPath(), "nstudio-setup-" + Guid.NewGuid().ToString("N") + ".zip");
        try
        {
            using (var fs = File.OpenRead(self))
            {
                var tail = new byte[16];
                fs.Seek(-16, SeekOrigin.End); fs.Read(tail, 0, 16);
                if (Encoding.ASCII.GetString(tail, 8, 8) != "NSTUDIOZ") throw new Exception("This installer is damaged. Download it again.");
                long len = BitConverter.ToInt64(tail, 0);
                fs.Seek(-16 - len, SeekOrigin.End);
                using (var outp = File.Create(zipPath))
                {
                    var buf = new byte[1 << 20]; long left = len;
                    while (left > 0) { int n = fs.Read(buf, 0, (int)Math.Min(buf.Length, left)); if (n <= 0) throw new Exception("This installer is damaged."); outp.Write(buf, 0, n); left -= n; }
                }
            }
            Directory.CreateDirectory(dir);
            string full = Path.GetFullPath(dir).TrimEnd('\\') + "\\";
            using (var zip = ZipFile.OpenRead(zipPath))
            {
                int i = 0, total = zip.Entries.Count;
                foreach (var e in zip.Entries)
                {
                    string target = Path.GetFullPath(Path.Combine(full, e.FullName));
                    if (!target.StartsWith(full, StringComparison.OrdinalIgnoreCase)) continue;
                    if (e.FullName.EndsWith("/")) { Directory.CreateDirectory(target); continue; }
                    Directory.CreateDirectory(Path.GetDirectoryName(target));
                    try { e.ExtractToFile(target, true); }
                    catch (IOException) { throw new Exception("NStudio is open. Quit it from the tray icon, then press Try again."); }
                    if (++i % 25 == 0) say("Copying files... " + (100 * i / total) + "%");
                }
            }
        }
        finally { try { File.Delete(zipPath); } catch { } }

        if (!register) return;
        say("Adding shortcuts...");
        string exe = Path.Combine(dir, "NStudio.exe");
        Shortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "NStudio.lnk"), exe, dir);
        if (desktopShortcut) Shortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "NStudio.lnk"), exe, dir);

        using (var k = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\NStudio"))
        {
            k.SetValue("DisplayName", "NStudio");
            k.SetValue("DisplayVersion", "1.0");
            k.SetValue("Publisher", "n1r0ntv");
            k.SetValue("DisplayIcon", exe);
            k.SetValue("InstallLocation", dir);
            k.SetValue("UninstallString", "\"" + exe + "\" --uninstall");
            k.SetValue("NoModify", 1, RegistryValueKind.DWord);
            k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            long size = 0;
            foreach (var f in Directory.GetFiles(dir, "*", SearchOption.AllDirectories)) try { size += new FileInfo(f).Length; } catch { }
            k.SetValue("EstimatedSize", (int)(size / 1024), RegistryValueKind.DWord);
        }
    }

    static void Shortcut(string lnk, string exe, string dir)
    {
        var type = Type.GetTypeFromProgID("WScript.Shell");
        object shell = Activator.CreateInstance(type);
        try
        {
            object sc = type.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { lnk });
            var st = sc.GetType();
            st.InvokeMember("TargetPath", BindingFlags.SetProperty, null, sc, new object[] { exe });
            st.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, sc, new object[] { dir });
            st.InvokeMember("IconLocation", BindingFlags.SetProperty, null, sc, new object[] { exe + ",0" });
            st.InvokeMember("Description", BindingFlags.SetProperty, null, sc, new object[] { "NStudio v1.0 - MADE BY n1r0ntv" });
            st.InvokeMember("Save", BindingFlags.InvokeMethod, null, sc, null);
            Marshal.FinalReleaseComObject(sc);
        }
        finally { Marshal.FinalReleaseComObject(shell); }
    }
}
