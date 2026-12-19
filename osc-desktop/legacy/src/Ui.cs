using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace OpenStarCloud.Legacy
{
    internal static class Theme
    {
        public static readonly Color Window = Color.FromArgb(15, 20, 28);
        public static readonly Color Header = Color.FromArgb(20, 27, 41);
        public static readonly Color Sidebar = Color.FromArgb(13, 19, 30);
        public static readonly Color Card = Color.FromArgb(23, 31, 45);
        public static readonly Color CardBorder = Color.FromArgb(35, 46, 66);
        public static readonly Color Text = Color.FromArgb(232, 238, 248);
        public static readonly Color Muted = Color.FromArgb(147, 161, 181);
        public static readonly Color Dim = Color.FromArgb(108, 122, 143);
        public static readonly Color Accent = Color.FromArgb(79, 141, 255);
        public static readonly Color AccentHover = Color.FromArgb(99, 158, 255);
        public static readonly Color Green = Color.FromArgb(61, 214, 140);
        public static readonly Color Red = Color.FromArgb(224, 91, 91);
        public static readonly Color Orange = Color.FromArgb(240, 170, 70);
        public static readonly Color Button = Color.FromArgb(34, 44, 61);
        public static readonly Color ButtonHover = Color.FromArgb(45, 58, 80);
        public static readonly Color Selected = Color.FromArgb(27, 42, 66);
        public static readonly Color Line = Color.FromArgb(32, 42, 60);

        public static readonly Font F8 = Make(8f, false);
        public static readonly Font F8B = Make(8f, true);
        public static readonly Font F9 = Make(9f, false);
        public static readonly Font F9B = Make(9f, true);
        public static readonly Font F10 = Make(10f, false);
        public static readonly Font F10B = Make(10f, true);
        public static readonly Font F11B = Make(11f, true);
        public static readonly Font F12B = Make(12f, true);
        public static readonly Font F14B = Make(14f, true);
        public static readonly Font F18B = Make(18f, true);

        public static Font Make(float size, bool bold)
        {
            try { return new Font("Microsoft Sans Serif", size, bold ? FontStyle.Bold : FontStyle.Regular); }
            catch { return new Font(FontFamily.GenericSansSerif, size, bold ? FontStyle.Bold : FontStyle.Regular); }
        }

        public static GraphicsPath Round(Rectangle rect, int radius)
        {
            GraphicsPath path = new GraphicsPath();
            int d = radius * 2;
            if (d <= 0)
            {
                path.AddRectangle(rect);
                return path;
            }
            path.AddArc(rect.X, rect.Y, d, d, 180, 90);
            path.AddArc(rect.Right - d, rect.Y, d, d, 270, 90);
            path.AddArc(rect.Right - d, rect.Bottom - d, d, d, 0, 90);
            path.AddArc(rect.X, rect.Bottom - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }
    }

    /// <summary>Rounded dark panel used for every content block.</summary>
    internal class Card : Panel
    {
        public int Radius = 8;

        public Card()
        {
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint
                | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
            BackColor = Theme.Window;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            Color parent = Parent != null ? Parent.BackColor : Theme.Window;
            e.Graphics.Clear(parent);
            Rectangle rect = new Rectangle(0, 0, Width - 1, Height - 1);
            using (GraphicsPath path = Theme.Round(rect, Radius))
            {
                using (SolidBrush fill = new SolidBrush(Theme.Card)) e.Graphics.FillPath(fill, path);
                using (Pen pen = new Pen(Theme.CardBorder)) e.Graphics.DrawPath(pen, path);
            }
        }
    }

    /// <summary>Flat rounded button with hover states; no visual-style dependency.</summary>
    internal class UiButton : Button
    {
        public Color FillColor = Theme.Button;
        public Color HoverColor = Theme.ButtonHover;
        public Color TextColor = Theme.Text;
        public int Radius = 6;
        public bool DrawBorder;
        public bool TextAlignLeft;
        public int TextPadding = 12;

        private bool _hover;
        private bool _down;

        public UiButton()
        {
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint
                | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
            FlatStyle = FlatStyle.Flat;
            FlatAppearance.BorderSize = 0;
            UseVisualStyleBackColor = false;
            Cursor = Cursors.Hand;
            TabStop = false;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            e.Graphics.Clear(Parent != null ? Parent.BackColor : Theme.Card);

            Color fill;
            if (!Enabled) fill = Color.FromArgb(28, 36, 50);
            else if (_down) fill = Darken(HoverColor);
            else if (_hover) fill = HoverColor;
            else fill = FillColor;

            Rectangle rect = new Rectangle(0, 0, Width - 1, Height - 1);
            using (GraphicsPath path = Theme.Round(rect, Radius))
            {
                using (SolidBrush brush = new SolidBrush(fill)) e.Graphics.FillPath(brush, path);
                if (DrawBorder)
                {
                    using (Pen pen = new Pen(Theme.CardBorder)) e.Graphics.DrawPath(pen, path);
                }
            }

            Color text = Enabled ? TextColor : Theme.Dim;
            TextFormatFlags flags = TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis;
            if (TextAlignLeft)
            {
                flags |= TextFormatFlags.Left;
                Rectangle textRect = new Rectangle(TextPadding, 0, Math.Max(0, Width - TextPadding - 8), Height);
                TextRenderer.DrawText(e.Graphics, Text, Font, textRect, text, flags);
            }
            else
            {
                flags |= TextFormatFlags.HorizontalCenter;
                TextRenderer.DrawText(e.Graphics, Text, Font, rect, text, flags);
            }
        }

        protected override void OnMouseEnter(EventArgs e)
        {
            _hover = true;
            Invalidate();
            base.OnMouseEnter(e);
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            _hover = false;
            _down = false;
            Invalidate();
            base.OnMouseLeave(e);
        }

        protected override void OnMouseDown(MouseEventArgs e)
        {
            if (e.Button == MouseButtons.Left) _down = true;
            Invalidate();
            base.OnMouseDown(e);
        }

        protected override void OnMouseUp(MouseEventArgs e)
        {
            _down = false;
            Invalidate();
            base.OnMouseUp(e);
        }

        private static Color Darken(Color color)
        {
            return Color.FromArgb(
                Math.Max(0, color.R - 18),
                Math.Max(0, color.G - 18),
                Math.Max(0, color.B - 18));
        }
    }

    /// <summary>Borderless dark modal with a custom title bar.</summary>
    internal class DarkDialog : Form
    {
        public const int WM_NCLBUTTONDOWN = 0xA1;
        public const int HTCAPTION = 0x2;

        [DllImport("user32.dll")]
        private static extern bool ReleaseCapture();

        [DllImport("user32.dll")]
        private static extern IntPtr SendMessage(IntPtr hWnd, int msg, int wParam, int lParam);

        protected readonly Panel HeaderBar;
        protected readonly Label HeaderTitle;
        private UiButton _closeButton;
        private readonly ResizeFrame _resize;

        public DarkDialog()
        {
            FormBorderStyle = FormBorderStyle.None;
            BackColor = Theme.Window;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.CenterParent;
            Font = Theme.F9;
            Icon = AppIcon.Get();
            ClientSize = new Size(460, 300);
            DoubleBuffered = true;
            _resize = new ResizeFrame(this);

            HeaderBar = new Panel();
            HeaderBar.SetBounds(0, 0, ClientSize.Width, 44);
            HeaderBar.BackColor = Theme.Header;
            HeaderBar.MouseDown += DragWindow;
            Controls.Add(HeaderBar);

            HeaderTitle = new Label();
            HeaderTitle.AutoSize = true;
            HeaderTitle.Font = Theme.F10B;
            HeaderTitle.ForeColor = Theme.Text;
            HeaderTitle.BackColor = Theme.Header;
            HeaderTitle.Location = new Point(16, 12);
            HeaderTitle.MouseDown += DragWindow;
            HeaderBar.Controls.Add(HeaderTitle);

            _closeButton = new UiButton();
            _closeButton.Text = "×";
            _closeButton.Font = Theme.F12B;
            _closeButton.FillColor = Theme.Header;
            _closeButton.HoverColor = Theme.Red;
            _closeButton.SetBounds(ClientSize.Width - 38, 7, 30, 30);
            _closeButton.Anchor = AnchorStyles.Top | AnchorStyles.Right;
            _closeButton.Click += delegate
            {
                DialogResult = DialogResult.Cancel;
                Close();
            };
            HeaderBar.Controls.Add(_closeButton);
        }

        protected void DragWindow(object sender, MouseEventArgs e)
        {
            if (e.Button != MouseButtons.Left) return;
            ReleaseCapture();
            SendMessage(Handle, WM_NCLBUTTONDOWN, HTCAPTION, 0);
        }

        protected override void OnClientSizeChanged(EventArgs e)
        {
            base.OnClientSizeChanged(e);
            if (HeaderBar != null)
            {
                HeaderBar.Width = ClientSize.Width;
            }
            if (_closeButton != null)
            {
                _closeButton.Left = ClientSize.Width - 38;
            }
        }

        /// <summary>
        /// Keeps every dialog inside the work area (taskbar excluded): the design size is
        /// the minimum, but it is lowered when the screen itself is smaller.
        /// </summary>
        protected override void OnLoad(EventArgs e)
        {
            FitToWorkingArea();
            base.OnLoad(e);
        }

        private void FitToWorkingArea()
        {
            Rectangle area = Screen.FromControl(this).WorkingArea;
            Size design = ClientSize;
            if (design.Width <= 0 || design.Height <= 0) design = new Size(460, 300);

            int minWidth = Math.Min(design.Width, area.Width);
            int minHeight = Math.Min(design.Height, area.Height);
            MinimumSize = new Size(minWidth, minHeight);

            int width = Math.Min(design.Width, area.Width);
            int height = Math.Min(design.Height, area.Height);
            if (width < minWidth) width = minWidth;
            if (height < minHeight) height = minHeight;
            if (width != ClientSize.Width || height != ClientSize.Height)
                ClientSize = new Size(width, height);
        }

        protected override void WndProc(ref Message m)
        {
            if (_resize != null && _resize.HandleNcHitTest(ref m)) return;
            base.WndProc(ref m);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            using (Pen pen = new Pen(Theme.CardBorder))
            {
                e.Graphics.DrawRectangle(pen, 0, 0, Width - 1, Height - 1);
            }
        }

        protected override bool ProcessDialogKey(Keys keyData)
        {
            if (keyData == Keys.Escape)
            {
                DialogResult = DialogResult.Cancel;
                Close();
                return true;
            }
            return base.ProcessDialogKey(keyData);
        }

        protected Label AddLabel(string text, int x, int y, Font font, Color color, Color back)
        {
            Label label = new Label();
            label.Text = text;
            label.AutoSize = true;
            label.Font = font;
            label.ForeColor = color;
            label.BackColor = back;
            label.Location = new Point(x, y);
            Controls.Add(label);
            return label;
        }

        protected UiButton AddButton(string text, int x, int y, int width, int height, bool primary)
        {
            UiButton button = new UiButton();
            button.Text = text;
            button.Font = Theme.F9B;
            button.SetBounds(x, y, width, height);
            if (primary)
            {
                button.FillColor = Theme.Accent;
                button.HoverColor = Theme.AccentHover;
                button.TextColor = Color.White;
            }
            Controls.Add(button);
            return button;
        }
    }

    internal static class UiText
    {
        public static string FormatBytes(long bytes)
        {
            if (bytes <= 0) return "0 MB";
            double mb = bytes / 1048576.0;
            if (mb >= 1024) return (mb / 1024.0).ToString("0.0") + " GB";
            return Math.Round(mb).ToString("0") + " MB";
        }

        public static string FormatSize(long bytes)
        {
            if (bytes <= 0) return "";
            double mb = bytes / 1048576.0;
            if (mb >= 1024) return (mb / 1024.0).ToString("0.0") + " GB";
            return mb.ToString("0.0") + " MB";
        }
    }
}
