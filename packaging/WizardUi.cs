// Shared look for NStudio Setup and the NStudio uninstaller (compiled into both exes).
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows.Forms;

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
    readonly System.Diagnostics.Stopwatch clock = System.Diagnostics.Stopwatch.StartNew(); int value; float shift; readonly System.Windows.Forms.Timer tick = new System.Windows.Forms.Timer { Interval = 16 };
    public bool Busy;
    public int Value { get { return value; } set { this.value = Math.Max(0, Math.Min(100, value)); Invalidate(); } }
    public SlimBar() { SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint, true); tick.Tick += delegate { if (!Busy || value != 0) return; shift = (float)(clock.Elapsed.TotalSeconds * 0.75 % 1.4); Invalidate(); }; tick.Start(); }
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


// Window frame shared by the setup and uninstall wizards: borderless, dark brand panel with the
// logo, name and motto on the left, a step tracker, page area on the right and a button bar.
class WizardForm : Form
{
    [DllImport("user32.dll")] static extern bool ReleaseCapture();
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, int msg, int w, int l);
    public static readonly Color Bg = Color.FromArgb(15, 17, 21), Side = Color.FromArgb(10, 12, 15), Text1 = Color.FromArgb(240, 244, 248),
        Text2 = Color.FromArgb(160, 170, 182), Faint = Color.FromArgb(110, 120, 132), Accent = Color.FromArgb(13, 216, 221), Line = Color.FromArgb(32, 38, 46);
    public const string Motto = "Made by a Clipper for a Clipper";
    protected readonly Panel page = new Panel();
    protected readonly Label stepLabel = new Label();
    protected readonly PillButton next = new PillButton(), back = new PillButton(), cancel = new PillButton();
    protected readonly Image logo = Ui.Logo();
    protected string[] Steps = new string[0];
    protected int step;

    public WizardForm(string title)
    {
        Text = title;
        try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
        FormBorderStyle = FormBorderStyle.None; StartPosition = FormStartPosition.CenterScreen; DoubleBuffered = true;
        BackColor = Bg; ForeColor = Text1; Font = new Font("Segoe UI", 10f); ClientSize = new Size(780, 480);
        MouseDown += Drag;
        var close = WindowButton("\u2715", 744); close.Click += delegate { OnCloseButton(); };
        var min = WindowButton("\u2013", 708); min.Click += delegate { WindowState = FormWindowState.Minimized; };
        var caption = new Label { Text = title, ForeColor = Faint, BackColor = Bg, Font = new Font("Segoe UI", 9f), AutoSize = true, Location = new Point(300, 12) };
        caption.MouseDown += Drag;
        page.Location = new Point(281, 40); page.Size = new Size(499, 360); page.BackColor = Bg; page.MouseDown += Drag;
        stepLabel.AutoSize = true; stepLabel.Location = new Point(300, 437); stepLabel.ForeColor = Faint; stepLabel.BackColor = Bg; stepLabel.Font = new Font("Segoe UI", 9f);
        Secondary(cancel, "Cancel", new Point(408, 424));
        Secondary(back, "Back", new Point(520, 424));
        next.Location = new Point(632, 424); next.Size = new Size(124, 40);
        Controls.AddRange(new Control[] { close, min, caption, page, stepLabel, cancel, back, next });
    }

    protected virtual void OnCloseButton() { Close(); }

    public static void Secondary(PillButton b, string text, Point at)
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

    protected void Drag(object sender, MouseEventArgs e)
    {
        if (e.Button != MouseButtons.Left) return;
        ReleaseCapture(); SendMessage(Handle, 0xA1, 2, 0);
    }

    protected void ClearPage() { page.Controls.Clear(); Invalidate(); page.Invalidate(); }

    protected Label Heading(string text, string sub)
    {
        var h = new Label { Text = text, Font = new Font("Segoe UI Semibold", 20f), AutoSize = true, Location = new Point(18, 14), BackColor = Bg, ForeColor = Text1 };
        page.Controls.Add(h);
        if (sub != null) page.Controls.Add(new Label { Text = sub, ForeColor = Text2, Font = new Font("Segoe UI", 10.5f), AutoSize = false, Size = new Size(460, 46), Location = new Point(21, 58), BackColor = Bg });
        return h;
    }

    protected Label Note(string text, int y, Color color)
    {
        var l = new Label { Text = text, ForeColor = color, BackColor = Bg, AutoSize = false, Size = new Size(460, 40), Location = new Point(21, y), Font = new Font("Segoe UI", 9f) };
        page.Controls.Add(l); return l;
    }

    protected void Place(Control c, int x, int y) { c.Location = new Point(x, y); page.Controls.Add(c); }

    // Ticked list drawn on the page.
    protected static void PaintList(Graphics g, string[] rows, int top, Color mark)
    {
        g.SmoothingMode = SmoothingMode.AntiAlias;
        using (var f = new Font("Segoe UI", 10.5f))
        using (var tick = new Pen(mark, 2f))
        using (var ring = new SolidBrush(Color.FromArgb(40, mark)))
        for (int i = 0; i < rows.Length; i++)
        {
            int y = top + i * 38;
            g.FillEllipse(ring, 21, y + 2, 22, 22);
            g.DrawLines(tick, new[] { new Point(27, y + 13), new Point(31, y + 17), new Point(38, y + 9) });
            TextRenderer.DrawText(g, rows[i], f, new Point(55, y + 3), Color.FromArgb(214, 220, 228));
        }
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics; g.SmoothingMode = SmoothingMode.AntiAlias; g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        var side = new Rectangle(0, 0, 280, ClientSize.Height);
        using (var b = new LinearGradientBrush(side, Color.FromArgb(8, 48, 54), Side, 90f)) g.FillRectangle(b, side);
        using (var glow = new GraphicsPath())
        {
            glow.AddEllipse(-60, 50, 400, 300);
            using (var pb = new PathGradientBrush(glow) { CenterColor = Color.FromArgb(70, 13, 216, 221), SurroundColors = new[] { Color.FromArgb(0, 13, 216, 221) } })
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
        TextRenderer.DrawText(g, Motto, new Font("Segoe UI Semibold", 9.5f, FontStyle.Italic), new Rectangle(0, 356, 280, 22), Color.FromArgb(200, 214, 224), TextFormatFlags.HorizontalCenter);
        int n = Steps.Length, span = n > 0 ? 224 / n : 0;
        for (int i = 0; i < n; i++)
        {
            int cx = 28 + span * i + span / 2;
            bool on = i <= step;
            using (var b = new SolidBrush(on ? Accent : Color.FromArgb(50, 60, 70))) g.FillEllipse(b, cx - 4, 400, 8, 8);
            TextRenderer.DrawText(g, Steps[i], new Font("Segoe UI", 8f), new Rectangle(cx - 40, 414, 80, 16), on ? Text2 : Faint, TextFormatFlags.HorizontalCenter);
        }
        using (var pen = new Pen(Line))
        {
            g.DrawLine(pen, 280, 0, 280, ClientSize.Height);
            g.DrawLine(pen, 281, 408, ClientSize.Width, 408);
            g.DrawRectangle(pen, 0, 0, ClientSize.Width - 1, ClientSize.Height - 1);
        }
    }
}
