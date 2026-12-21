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

[assembly: AssemblyTitle("NStudio Setup")]
[assembly: AssemblyDescription("Installs NStudio, the free video editor for clippers")]
[assembly: AssemblyCompany("n1r0ntv")]
[assembly: AssemblyProduct("NStudio")]
[assembly: AssemblyCopyright("Copyright (c) 2026 n1r0ntv")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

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
        Text2 = Color.FromArgb(160, 170, 182), Faint = Color.FromArgb(110, 120, 132), Accent = Color.FromArgb(13, 216, 221), Line = Color.FromArgb(32, 38, 46);
    const string SizeText = "about 800 MB";
    const string Terms =
        "NSTUDIO - TERMS OF USE\r\n\r\n" +
        "NStudio is free software made by n1r0ntv. Made by a Clipper for a Clipper. You may install and use it on any number of your own computers, free of charge.\r\n\r\n" +
        "1. No warranty. NStudio is provided \"as is\", without any warranty of any kind. The author is not responsible for any loss of data, files, videos or accounts that comes from using it. Keep copies of anything important.\r\n\r\n" +
        "2. Your content. You are responsible for the videos, music, clips and other material you edit, download or post with NStudio. Only use material you own or have permission to use, and follow the rules of every platform you post to (YouTube, TikTok, Kick, Twitch and others).\r\n\r\n" +
        "3. Accounts. If you connect a posting service, NStudio stores its key on this PC only, encrypted with your Windows account. It is never sent anywhere except to that service.\r\n\r\n" +
        "4. Updates. NStudio checks for free updates when it starts. No personal information is collected or sent.\r\n\r\n" +
        "5. Third-party software. NStudio includes software made by others, each under its own licence: Python (PSF licence), FFmpeg (GPLv3), yt-dlp (Unlicense), Deno (MIT), faster-whisper and CTranslate2 (MIT), Whisper models (MIT), OpenCV (Apache 2.0), PyAV (BSD), Transformers.js (Apache 2.0), fonts under the SIL Open Font Licence, and sounds and music under CC0 or CC BY. Full details are in THIRD-PARTY-NOTICES.md in the install folder.\r\n\r\n" +
        "6. Trademarks. YouTube, TikTok, Kick, Twitch, Instagram and other names are trademarks of their owners. NStudio is not made by, endorsed by or affiliated with any of them.\r\n\r\n" +
        "By choosing \"I accept\" you agree to these terms.";

    readonly Panel page = new Panel();
    readonly Label stepLabel = new Label();
    readonly PillButton next = new PillButton(), back = new PillButton(), cancel = new PillButton();
    readonly TickBox accept = new TickBox(), desktop = new TickBox(), startMenu = new TickBox(), launch = new TickBox();
    readonly TextBox folder = new TextBox();
    readonly Label space = new Label(), status = new Label(), detail = new Label();
    readonly SlimBar bar = new SlimBar();
    readonly Image logo = Ui.Logo();
    int step; bool installing, done;

    public static string DefaultDir()
    {
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "NStudio");
    }

    public SetupForm()
    {
        Text = "NStudio Setup";
        try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
        FormBorderStyle = FormBorderStyle.None; StartPosition = FormStartPosition.CenterScreen; DoubleBuffered = true;
        BackColor = Bg; ForeColor = Text1; Font = new Font("Segoe UI", 10f); ClientSize = new Size(780, 480);
        MouseDown += Drag;

        var close = WindowButton("\u2715", 744); close.Click += delegate { AskCancel(); };
        var min = WindowButton("\u2013", 708); min.Click += delegate { WindowState = FormWindowState.Minimized; };
        var caption = new Label { Text = "NStudio Setup", ForeColor = Faint, BackColor = Bg, Font = new Font("Segoe UI", 9f), AutoSize = true, Location = new Point(300, 12) };
        caption.MouseDown += Drag;

        page.Location = new Point(281, 40); page.Size = new Size(499, 360); page.BackColor = Bg; page.MouseDown += Drag;

        stepLabel.AutoSize = true; stepLabel.Location = new Point(300, 437); stepLabel.ForeColor = Faint; stepLabel.BackColor = Bg; stepLabel.Font = new Font("Segoe UI", 9f);
        Secondary(cancel, "Cancel", new Point(408, 424)); cancel.Click += delegate { if (done) Close(); else AskCancel(); };
        Secondary(back, "Back", new Point(520, 424)); back.Click += delegate { if (step > 0 && !installing) GoTo(step - 1); };
        next.Location = new Point(632, 424); next.Size = new Size(124, 40); next.Click += delegate { Next(); };

        accept.Text = "I accept the terms"; desktop.Text = "Create a desktop shortcut"; startMenu.Text = "Add to the Start menu"; launch.Text = "Launch NStudio now";
        desktop.Checked = startMenu.Checked = launch.Checked = true;
        foreach (var tb in new[] { accept, desktop, startMenu, launch }) { tb.ForeColor = Text1; tb.BackColor = Bg; tb.Size = new Size(380, 26); tb.Font = new Font("Segoe UI", 10f); }
        accept.Click += delegate { next.Enabled = accept.Checked; };

        folder.Text = DefaultDir(); folder.BackColor = Color.FromArgb(24, 28, 34); folder.ForeColor = Text1; folder.BorderStyle = BorderStyle.FixedSingle; folder.Font = new Font("Segoe UI", 10f);
        folder.TextChanged += delegate { UpdateSpace(); };

        Controls.AddRange(new Control[] { close, min, caption, page, stepLabel, cancel, back, next });
        GoTo(0);
    }

    static void Secondary(PillButton b, string text, Point at)
    {
        b.Text = text; b.Location = at; b.Size = new Size(104, 40);
        b.Fill = Color.FromArgb(30, 35, 42); b.Hover = Color.FromArgb(42, 48, 57); b.Ink = Color.FromArgb(220, 226, 234);
        b.Font = new Font("Segoe UI", 10f);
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

    void AskCancel()
    {
        if (done) { Close(); return; }
        if (installing) { MessageBox.Show(this, "Please wait until NStudio has finished installing.", "NStudio Setup", MessageBoxButtons.OK, MessageBoxIcon.Information); return; }
        if (MessageBox.Show(this, "Are you sure you want to cancel NStudio Setup?", "NStudio Setup", MessageBoxButtons.YesNo, MessageBoxIcon.Question) == DialogResult.Yes) Close();
    }

    Label Heading(string text, string sub)
    {
        var h = new Label { Text = text, Font = new Font("Segoe UI Semibold", 20f), AutoSize = true, Location = new Point(18, 14), BackColor = Bg, ForeColor = Text1 };
        page.Controls.Add(h);
        if (sub != null) page.Controls.Add(new Label { Text = sub, ForeColor = Text2, Font = new Font("Segoe UI", 10.5f), AutoSize = false, Size = new Size(460, 46), Location = new Point(21, 58), BackColor = Bg });
        return h;
    }

    void Place(Control c, int x, int y) { c.Location = new Point(x, y); page.Controls.Add(c); }

    void GoTo(int n)
    {
        step = n; page.Controls.Clear(); page.Paint -= PaintFeatures; Invalidate(); page.Invalidate();
        back.Visible = n > 0 && n < 3; cancel.Visible = n < 4; next.Enabled = true; stepLabel.Text = n < 4 ? "Step " + (n + 1) + " of 4" : "";
        if (n == 0)
        {
            Heading("Welcome to NStudio Setup", "This will install NStudio v1.0 on your computer. Close other programs before you continue.");
            page.Paint += PaintFeatures; page.Invalidate();
            next.Text = "Next";
        }
        else if (n == 1)
        {
            Heading("Terms of use", "Please read the terms below before installing NStudio.");
            var box = new TextBox { Multiline = true, ReadOnly = true, ScrollBars = ScrollBars.Vertical, Text = Terms, BackColor = Color.FromArgb(22, 26, 32), ForeColor = Color.FromArgb(200, 208, 218), BorderStyle = BorderStyle.FixedSingle, Font = new Font("Segoe UI", 9.5f), Size = new Size(458, 196), TabStop = false };
            Place(box, 21, 108); box.Select(0, 0);
            Place(accept, 21, 318); next.Enabled = accept.Checked; next.Text = "Next";
        }
        else if (n == 2)
        {
            Heading("Choose where to install", "NStudio will be installed in this folder. To use a different folder, press Browse.");
            page.Controls.Add(new Label { Text = "Install location", ForeColor = Text2, BackColor = Bg, AutoSize = true, Location = new Point(21, 108), Font = new Font("Segoe UI", 9f) });
            folder.Size = new Size(346, 30); Place(folder, 21, 130);
            var browse = new PillButton(); Secondary(browse, "Browse...", new Point(377, 126)); browse.Size = new Size(102, 34); page.Controls.Add(browse);
            browse.Click += delegate
            {
                using (var d = new FolderBrowserDialog { Description = "Choose a folder for NStudio", SelectedPath = Directory.Exists(folder.Text) ? folder.Text : DefaultDir() })
                    if (d.ShowDialog(this) == DialogResult.OK) folder.Text = d.SelectedPath.EndsWith("NStudio", StringComparison.OrdinalIgnoreCase) ? d.SelectedPath : Path.Combine(d.SelectedPath, "NStudio");
            };
            space.ForeColor = Faint; space.BackColor = Bg; space.AutoSize = false; space.Size = new Size(460, 20); space.Font = new Font("Segoe UI", 9f); Place(space, 21, 168); UpdateSpace();
            page.Controls.Add(new Label { Text = "Shortcuts", ForeColor = Text2, BackColor = Bg, AutoSize = true, Location = new Point(21, 214), Font = new Font("Segoe UI", 9f) });
            Place(desktop, 21, 240); Place(startMenu, 21, 274);
            next.Text = "Install";
        }
        else if (n == 3)
        {
            Heading("Installing NStudio", "Please wait while NStudio is installed. This takes about a minute.");
            bar.Size = new Size(458, 8); bar.Busy = true; bar.Value = 0; Place(bar, 21, 136);
            status.ForeColor = Text1; status.BackColor = Bg; status.AutoSize = false; status.Size = new Size(458, 22); status.Text = "Getting ready..."; Place(status, 21, 156);
            detail.ForeColor = Faint; detail.BackColor = Bg; detail.AutoSize = false; detail.Size = new Size(458, 40); detail.Font = new Font("Segoe UI", 9f); detail.Text = "Installing to " + folder.Text; Place(detail, 21, 182);
            next.Text = "Next"; next.Enabled = false;
        }
        else
        {
            var h = Heading("NStudio is ready", "NStudio has been installed on your computer. You can open it from the Start menu" + (desktop.Checked ? " or your desktop." : "."));
            Place(launch, 21, 120);
            page.Controls.Add(new Label { Text = "Uninstall any time from Settings > Apps > Installed apps.", ForeColor = Faint, BackColor = Bg, AutoSize = true, Location = new Point(21, 162), Font = new Font("Segoe UI", 9f) });
            next.Text = "Finish"; next.Enabled = true;
        }
    }

    void UpdateSpace()
    {
        string text = "Space required: " + SizeText;
        try
        {
            var root = Path.GetPathRoot(Path.GetFullPath(folder.Text));
            var free = new DriveInfo(root).AvailableFreeSpace / (1024.0 * 1024 * 1024);
            text += "     Space available: " + free.ToString("0.0") + " GB";
            space.ForeColor = free < 2 ? Color.FromArgb(255, 170, 120) : Faint;
        }
        catch { }
        space.Text = text;
    }

    void Next()
    {
        if (step == 0 || step == 1) { GoTo(step + 1); return; }
        if (step == 2)
        {
            string dir;
            try { dir = Path.GetFullPath(folder.Text.Trim()); }
            catch { MessageBox.Show(this, "That folder name is not valid.", "NStudio Setup", MessageBoxButtons.OK, MessageBoxIcon.Warning); return; }
            GoTo(3); Start(dir); return;
        }
        if (step == 4) { if (launch.Checked) Open(installedDir); Close(); }
    }

    string installedDir;

    void PaintFeatures(object sender, PaintEventArgs e)
    {
        var g = e.Graphics; g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
        string[] rows = { "Cut clips, gameplay and streams into shorts", "AI captions that run on your PC, offline", "Python, FFmpeg and a fast caption model included", "Free, with free updates" };
        using (var f = new Font("Segoe UI", 10.5f))
        using (var tick = new Pen(Accent, 2f))
        using (var ring = new SolidBrush(Color.FromArgb(18, 52, 58)))
        for (int i = 0; i < rows.Length; i++)
        {
            int y = 124 + i * 38;
            g.FillEllipse(ring, 21, y + 2, 22, 22);
            g.DrawLines(tick, new[] { new Point(27, y + 13), new Point(31, y + 17), new Point(38, y + 9) });
            TextRenderer.DrawText(g, rows[i], f, new Point(55, y + 3), Color.FromArgb(214, 220, 228));
        }
        TextRenderer.DrawText(g, "Press Next to continue.", new Font("Segoe UI", 9.5f), new Point(21, 300), Faint);
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics; g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
        g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
        var side = new Rectangle(0, 0, 280, ClientSize.Height);
        using (var b = new System.Drawing.Drawing2D.LinearGradientBrush(side, Color.FromArgb(8, 48, 54), Side, 90f)) g.FillRectangle(b, side);
        using (var glow = new System.Drawing.Drawing2D.GraphicsPath())
        {
            glow.AddEllipse(-60, 50, 400, 300);
            using (var pb = new System.Drawing.Drawing2D.PathGradientBrush(glow) { CenterColor = Color.FromArgb(70, 13, 216, 221), SurroundColors = new[] { Color.FromArgb(0, 13, 216, 221) } })
                g.FillPath(pb, glow);
        }
        if (logo != null)
        {
            var lr = new Rectangle(55, 104, 170, 170);
            using (var shadow = Ui.Round(new Rectangle(lr.X - 3, lr.Y + 6, lr.Width + 6, lr.Height + 6), 34)) using (var sb = new SolidBrush(Color.FromArgb(90, 0, 0, 0))) g.FillPath(sb, shadow);
            using (var clip = Ui.Round(lr, 30)) { g.SetClip(clip); g.DrawImage(logo, lr); g.ResetClip(); using (var pen = new Pen(Color.FromArgb(70, 120, 240, 236), 1.5f)) g.DrawPath(pen, clip); }
        }
        TextRenderer.DrawText(g, "NStudio", new Font("Segoe UI Semibold", 17f), new Rectangle(0, 294, 280, 34), Text1, TextFormatFlags.HorizontalCenter);
        TextRenderer.DrawText(g, "v1.0  \u00b7  MADE BY n1r0ntv", new Font("Segoe UI", 9f), new Rectangle(0, 330, 280, 20), Color.FromArgb(120, 214, 208), TextFormatFlags.HorizontalCenter);
        TextRenderer.DrawText(g, "Made by a Clipper for a Clipper", new Font("Segoe UI Semibold", 9.5f, FontStyle.Italic), new Rectangle(0, 356, 280, 22), Color.FromArgb(200, 214, 224), TextFormatFlags.HorizontalCenter);
        // Step list at the bottom of the brand panel.
        string[] steps = { "Welcome", "Terms", "Location", "Install" };
        for (int i = 0; i < steps.Length; i++)
        {
            int x = 34 + i * 56;
            bool on = i <= Math.Min(step, 3);
            using (var b = new SolidBrush(on ? Accent : Color.FromArgb(50, 60, 70))) g.FillEllipse(b, x + 18, 400, 8, 8);
            TextRenderer.DrawText(g, steps[i], new Font("Segoe UI", 8f), new Rectangle(x - 6, 414, 56, 16), on ? Text2 : Faint, TextFormatFlags.HorizontalCenter);
        }
        using (var pen = new Pen(Line))
        {
            g.DrawLine(pen, 280, 0, 280, ClientSize.Height);
            g.DrawLine(pen, 281, 408, ClientSize.Width, 408);
            g.DrawRectangle(pen, 0, 0, ClientSize.Width - 1, ClientSize.Height - 1);
        }
    }


    void Start(string dir)
    {
        installing = true; Invalidate();
        bool wantDesktop = desktop.Checked, wantStart = startMenu.Checked;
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
                }), true, wantStart);
            }
            catch (Exception ex) { error = ex.Message; }
            BeginInvoke((MethodInvoker)delegate
            {
                installing = false; bar.Busy = false;
                if (error == null) { installedDir = dir; done = true; bar.Value = 100; GoTo(4); }
                else
                {
                    bar.Value = 0; status.ForeColor = Color.FromArgb(255, 170, 120); status.Text = "NStudio could not be installed.";
                    detail.Text = error; back.Visible = true; next.Text = "Try again"; next.Enabled = true; step = 2;
                }
            });
        });
        t.IsBackground = true; t.Start();
    }

    static void Open(string dir)
    {
        try { Process.Start(new ProcessStartInfo(Path.Combine(dir, "NStudio.exe")) { WorkingDirectory = dir }); } catch { }
    }
    public static void Install(string dir, bool desktopShortcut, Action<string> say, bool register = true, bool startMenu = true)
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
        if (startMenu) Shortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "NStudio.lnk"), exe, dir);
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
            st.InvokeMember("Description", BindingFlags.SetProperty, null, sc, new object[] { "NStudio v1.0 - Made by a Clipper for a Clipper" });
            st.InvokeMember("Save", BindingFlags.InvokeMethod, null, sc, null);
            Marshal.FinalReleaseComObject(sc);
        }
        finally { Marshal.FinalReleaseComObject(shell); }
    }
}
