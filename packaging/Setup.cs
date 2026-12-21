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

// A rounded, owner-drawn button.
class PillButton : Control
{
    public Color Fill = Color.FromArgb(13, 216, 221), Hover = Color.FromArgb(80, 236, 232), Ink = Color.FromArgb(6, 22, 26);
    bool over;
    public PillButton() { SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.SupportsTransparentBackColor, true); Cursor = Cursors.Hand; Font = new Font("Segoe UI Semibold", 11f); }
    protected override void OnMouseEnter(EventArgs e) { over = true; Invalidate(); base.OnMouseEnter(e); }
    protected override void OnMouseLeave(EventArgs e) { over = false; Invalidate(); base.OnMouseLeave(e); }
    protected override void OnEnabledChanged(EventArgs e) { Invalidate(); base.OnEnabledChanged(e); }
    protected override void OnTextChanged(EventArgs e) { Invalidate(); base.OnTextChanged(e); }
    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics; g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias; g.Clear(Parent.BackColor);
        using (var path = Ui.Round(new Rectangle(0, 0, Width - 1, Height - 1), Height / 2))
        using (var b = new SolidBrush(!Enabled ? Color.FromArgb(52, 60, 70) : over ? Hover : Fill)) g.FillPath(b, path);
        TextRenderer.DrawText(g, Text, Font, ClientRectangle, Enabled ? Ink : Color.FromArgb(150, 160, 170), TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
    }
}

// A slim progress line with a moving glow while waiting.
class SlimBar : Control
{
    int value; float shift; readonly System.Windows.Forms.Timer tick = new System.Windows.Forms.Timer { Interval = 16 };
    public bool Busy;
    public int Value { get { return value; } set { this.value = Math.Max(0, Math.Min(100, value)); Invalidate(); } }
    public SlimBar() { SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint, true); tick.Tick += delegate { shift = (shift + 0.012f) % 1.4f; Invalidate(); }; tick.Start(); }
    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics; g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias; g.Clear(Parent.BackColor);
        var r = new Rectangle(0, 0, Width - 1, Height - 1);
        using (var p = Ui.Round(r, Height / 2)) using (var b = new SolidBrush(Color.FromArgb(38, 44, 52))) g.FillPath(b, p);
        int w = Busy && value == 0 ? Width / 3 : (int)(Width * value / 100.0);
        int x = Busy && value == 0 ? (int)((shift - 0.4f) * Width) : 0;
        if (w < Height) return;
        var fill = new Rectangle(x, 0, w, Height - 1);
        g.SetClip(r);
        using (var p = Ui.Round(fill, Height / 2))
        using (var b = new System.Drawing.Drawing2D.LinearGradientBrush(fill, Color.FromArgb(0, 141, 154), Color.FromArgb(83, 240, 226), 0f)) g.FillPath(b, p);
    }
}

// A flat check box with a teal tick.
class TickBox : Control
{
    bool on;
    public bool Checked { get { return on; } set { on = value; Invalidate(); } }
    public TickBox() { SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer, true); Cursor = Cursors.Hand; }
    protected override void OnClick(EventArgs e) { if (Enabled) Checked = !Checked; base.OnClick(e); }
    protected override void OnEnabledChanged(EventArgs e) { Invalidate(); base.OnEnabledChanged(e); }
    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics; g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias; g.Clear(Parent.BackColor);
        var box = new Rectangle(0, (Height - 18) / 2, 18, 18);
        using (var p = Ui.Round(box, 5))
        {
            if (Checked) { using (var b = new SolidBrush(Color.FromArgb(13, 216, 221))) g.FillPath(b, p); using (var pen = new Pen(Color.FromArgb(6, 22, 26), 2.2f)) g.DrawLines(pen, new[] { new Point(box.X + 4, box.Y + 9), new Point(box.X + 8, box.Y + 13), new Point(box.X + 14, box.Y + 5) }); }
            else using (var pen = new Pen(Color.FromArgb(90, 100, 112), 1.5f)) g.DrawPath(pen, p);
        }
        TextRenderer.DrawText(g, Text.Trim(), Font, new Point(28, (Height - Font.Height) / 2), Enabled ? ForeColor : Color.FromArgb(100, 110, 120));
    }
}

static class Ui
{
    public static System.Drawing.Drawing2D.GraphicsPath Round(Rectangle r, int radius)
    {
        int d = Math.Max(1, Math.Min(radius * 2, Math.Min(r.Width, r.Height)));
        var p = new System.Drawing.Drawing2D.GraphicsPath();
        p.AddArc(r.X, r.Y, d, d, 180, 90); p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
        p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90); p.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
        p.CloseFigure(); return p;
    }
    public static Image Logo()
    {
        try { using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream("logo.png")) return s == null ? null : Image.FromStream(s); } catch { return null; }
    }
}

class SetupForm : Form
{
    [DllImport("user32.dll")] static extern bool ReleaseCapture();
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, int msg, int w, int l);
    static readonly Color Bg = Color.FromArgb(15, 17, 21), Side = Color.FromArgb(10, 12, 15), Text1 = Color.FromArgb(240, 244, 248),
        Text2 = Color.FromArgb(160, 170, 182), Accent = Color.FromArgb(13, 216, 221);
    readonly Label status = new Label();
    readonly SlimBar bar = new SlimBar();
    readonly TickBox desktop = new TickBox();
    readonly PillButton go = new PillButton();
    readonly Label head = new Label(), sub = new Label();
    readonly Panel features = new Panel();
    readonly string dir = DefaultDir();
    readonly Image logo = Ui.Logo();
    bool done;

    public static string DefaultDir()
    {
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "NStudio");
    }

    public SetupForm()
    {
        Text = "Install NStudio";
        try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
        FormBorderStyle = FormBorderStyle.None; StartPosition = FormStartPosition.CenterScreen; DoubleBuffered = true;
        BackColor = Bg; ForeColor = Text1; Font = new Font("Segoe UI", 10f); ClientSize = new Size(760, 440);
        MouseDown += Drag;

        var close = WindowButton("\u2715", 724); close.Click += delegate { Close(); };
        var min = WindowButton("\u2013", 688); min.Click += delegate { WindowState = FormWindowState.Minimized; };

        head.Text = "Install NStudio"; head.Font = new Font("Segoe UI Semibold", 24f); head.AutoSize = true; head.Location = new Point(312, 52);
        sub.Text = "The free video editor made for clippers."; sub.ForeColor = Text2; sub.Font = new Font("Segoe UI", 11.5f); sub.AutoSize = true; sub.Location = new Point(316, 100);
        foreach (var c in new Control[] { head, sub }) { c.BackColor = Bg; c.MouseDown += Drag; }

        features.Location = new Point(316, 146); features.Size = new Size(410, 112); features.BackColor = Bg;
        features.Paint += PaintFeatures; features.MouseDown += Drag;

        var where = new Label { Text = "Installs to  " + dir, ForeColor = Color.FromArgb(110, 120, 132), Font = new Font("Segoe UI", 8.5f), AutoSize = false, Size = new Size(420, 18), Location = new Point(316, 274), BackColor = Bg, AutoEllipsis = true };
        desktop.Text = "  Add a desktop shortcut"; desktop.Checked = true; desktop.AutoSize = false; desktop.Size = new Size(260, 26); desktop.Location = new Point(316, 298);
        desktop.ForeColor = Text2; desktop.BackColor = Bg;

        bar.Location = new Point(316, 352); bar.Size = new Size(260, 6); bar.Visible = false;
        status.AutoSize = false; status.Location = new Point(314, 364); status.Size = new Size(270, 40); status.ForeColor = Text2; status.BackColor = Bg;
        status.Font = new Font("Segoe UI", 9f); status.Text = "Free to use. Licences are in the install folder.";
        go.Text = "Install"; go.Location = new Point(596, 352); go.Size = new Size(136, 46);
        go.Click += delegate { if (done) { Open(); Close(); } else Start(); };
        Controls.AddRange(new Control[] { close, min, head, sub, features, where, desktop, bar, status, go });
        AcceptButton = null;
    }

    Label WindowButton(string glyph, int x)
    {
        var b = new Label { Text = glyph, Font = new Font("Segoe UI", 10.5f), ForeColor = Text2, BackColor = Bg, Size = new Size(32, 28), Location = new Point(x, 6), TextAlign = ContentAlignment.MiddleCenter, Cursor = Cursors.Hand };
        b.MouseEnter += delegate { b.BackColor = glyph == "\u2715" ? Color.FromArgb(196, 43, 28) : Color.FromArgb(40, 46, 54); b.ForeColor = Text1; };
        b.MouseLeave += delegate { b.BackColor = Bg; b.ForeColor = Text2; };
        return b;
    }

    void Drag(object sender, MouseEventArgs e)
    {
        if (e.Button != MouseButtons.Left) return;
        ReleaseCapture(); SendMessage(Handle, 0xA1, 2, 0);
    }

    void PaintFeatures(object sender, PaintEventArgs e)
    {
        var g = e.Graphics; g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
        g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;
        string[] rows = { "Cut clips, gameplay and streams into shorts", "AI captions that run on your PC, offline", "Everything included, no extra downloads" };
        using (var f = new Font("Segoe UI", 10.5f))
        using (var tick = new Pen(Accent, 2f))
        using (var ring = new SolidBrush(Color.FromArgb(18, 52, 58)))
        for (int i = 0; i < rows.Length; i++)
        {
            int y = i * 36;
            g.FillEllipse(ring, 0, y + 2, 22, 22);
            g.DrawLines(tick, new[] { new Point(6, y + 13), new Point(10, y + 17), new Point(17, y + 9) });
            TextRenderer.DrawText(g, rows[i], f, new Point(34, y + 3), Color.FromArgb(214, 220, 228));
        }
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics; g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
        g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
        // Left brand panel: dark gradient with a teal glow, logo, name.
        var side = new Rectangle(0, 0, 280, ClientSize.Height);
        using (var b = new System.Drawing.Drawing2D.LinearGradientBrush(side, Color.FromArgb(8, 48, 54), Side, 90f)) g.FillRectangle(b, side);
        using (var glow = new System.Drawing.Drawing2D.GraphicsPath())
        {
            glow.AddEllipse(-60, 40, 400, 300);
            using (var pb = new System.Drawing.Drawing2D.PathGradientBrush(glow) { CenterColor = Color.FromArgb(70, 13, 216, 221), SurroundColors = new[] { Color.FromArgb(0, 13, 216, 221) } })
                g.FillPath(pb, glow);
        }
        if (logo != null)
        {
            var lr = new Rectangle(55, 92, 170, 170);
            using (var shadow = Ui.Round(new Rectangle(lr.X - 3, lr.Y + 6, lr.Width + 6, lr.Height + 6), 34)) using (var sb = new SolidBrush(Color.FromArgb(90, 0, 0, 0))) g.FillPath(sb, shadow);
            using (var clip = Ui.Round(lr, 30)) { g.SetClip(clip); g.DrawImage(logo, lr); g.ResetClip(); using (var pen = new Pen(Color.FromArgb(70, 120, 240, 236), 1.5f)) g.DrawPath(pen, clip); }
        }
        TextRenderer.DrawText(g, "NStudio", new Font("Segoe UI Semibold", 17f), new Rectangle(0, 282, 280, 34), Text1, TextFormatFlags.HorizontalCenter);
        TextRenderer.DrawText(g, "v1.0  \u00b7  MADE BY n1r0ntv", new Font("Segoe UI", 9f), new Rectangle(0, 318, 280, 20), Color.FromArgb(120, 214, 208), TextFormatFlags.HorizontalCenter);
        using (var pen = new Pen(Color.FromArgb(32, 38, 46))) { g.DrawLine(pen, 280, 0, 280, ClientSize.Height); g.DrawRectangle(pen, 0, 0, ClientSize.Width - 1, ClientSize.Height - 1); }
    }

    void Start()
    {
        go.Enabled = false; desktop.Enabled = false; bar.Visible = true; bar.Busy = true; bar.Value = 0;
        head.Text = "Installing..."; sub.Text = "This takes about a minute.";
        status.ForeColor = Text2; status.Text = "Getting ready...";
        bool wantDesktop = desktop.Checked;
        var t = new Thread(() =>
        {
            string error = null;
            try
            {
                Install(dir, wantDesktop, s => BeginInvoke((MethodInvoker)delegate
                {
                    status.Text = s;
                    int pct = s.LastIndexOf(' '); int v;
                    if (s.EndsWith("%") && int.TryParse(s.Substring(pct + 1).TrimEnd('%'), out v)) bar.Value = Math.Max(1, v);
                }));
            }
            catch (Exception ex) { error = ex.Message; }
            BeginInvoke((MethodInvoker)delegate
            {
                bar.Busy = false; go.Enabled = true;
                if (error == null)
                {
                    done = true; bar.Value = 100; head.Text = "You're all set"; sub.Text = "NStudio is installed and ready to go.";
                    status.Text = wantDesktop ? "Find it on your desktop and in the Start menu." : "Find it in the Start menu."; go.Text = "Open NStudio";
                }
                else
                {
                    bar.Value = 0; head.Text = "Install NStudio"; sub.Text = "Something went wrong.";
                    status.ForeColor = Color.FromArgb(255, 170, 120); status.Text = error; go.Text = "Try again"; desktop.Enabled = true;
                }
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
