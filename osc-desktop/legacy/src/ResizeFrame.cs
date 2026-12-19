using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace OpenStarCloud.Legacy
{
    /// <summary>
    /// Edge/corner resizing for borderless (FormBorderStyle.None) windows.
    ///
    /// Two pieces work together:
    /// 1. the form answers WM_NCHITTEST for the client pixels it still owns (dialogs, and
    ///    any area not covered by a child control);
    /// 2. the panels that cover the client area get the resize cursor on mouse move and,
    ///    on a mouse down inside the border, start the same native sizing loop that
    ///    WM_NCLBUTTONDOWN/HTCAPTION uses for window dragging (see DragWindow in MainForm).
    ///    Without (2) a borderless window whose client area is fully covered by child
    ///    controls could never be resized: the child window owns those pixels.
    /// </summary>
    internal sealed class ResizeFrame
    {
        public const int WM_NCHITTEST = 0x0084;
        public const int WM_NCLBUTTONDOWN = 0x00A1;
        public const int HTTRANSPARENT = -1;
        public const int HTCLIENT = 1;
        public const int HTLEFT = 10;
        public const int HTRIGHT = 11;
        public const int HTTOP = 12;
        public const int HTTOPLEFT = 13;
        public const int HTTOPRIGHT = 14;
        public const int HTBOTTOM = 15;
        public const int HTBOTTOMLEFT = 16;
        public const int HTBOTTOMRIGHT = 17;

        /// <summary>Thickness of the draggable window border, in pixels.</summary>
        public const int Edge = 6;

        /// <summary>Corner grip size (a corner is Edge wide but Corner long on both axes).</summary>
        public const int Corner = 16;

        private readonly Form _form;

        [DllImport("user32.dll")]
        private static extern bool ReleaseCapture();

        [DllImport("user32.dll")]
        private static extern IntPtr SendMessage(IntPtr hWnd, int msg, int wParam, int lParam);

        public ResizeFrame(Form form)
        {
            _form = form;
        }

        /// <summary>Cursor/click feedback for a panel that covers the window edges.</summary>
        public void Attach(Control host)
        {
            if (host == null) return;
            host.MouseMove += OnHostMouseMove;
            host.MouseLeave += OnHostMouseLeave;
            host.MouseDown += OnHostMouseDown;
        }

        /// <summary>
        /// Cursor feedback only. Used for hosts that already own MouseDown
        /// (the draggable header), so window moving is not swallowed by a resize.
        /// </summary>
        public void AttachCursor(Control host)
        {
            if (host == null) return;
            host.MouseMove += OnHostMouseMove;
            host.MouseLeave += OnHostMouseLeave;
        }

        public int HitTestAtCursor()
        {
            return HitTest(Cursor.Position);
        }

        /// <summary>Resize-border hit test with screen coordinates; 0 means "not on the border".</summary>
        public int HitTest(Point screenPoint)
        {
            if (_form == null || _form.IsDisposed) return 0;
            return HitTest(_form.ClientSize, _form.PointToClient(screenPoint));
        }

        /// <summary>Resize-border hit test with client coordinates of a window of the given size.</summary>
        public static int HitTest(Size clientSize, Point point)
        {
            if (clientSize.Width <= 0 || clientSize.Height <= 0) return 0;
            if (point.X < 0 || point.Y < 0 || point.X >= clientSize.Width || point.Y >= clientSize.Height) return 0;

            bool left = point.X < Edge;
            bool right = point.X >= clientSize.Width - Edge;
            bool top = point.Y < Edge;
            bool bottom = point.Y >= clientSize.Height - Edge;
            if (!left && !right && !top && !bottom) return 0;

            bool nearLeft = point.X < Corner;
            bool nearRight = point.X >= clientSize.Width - Corner;
            bool nearTop = point.Y < Corner;
            bool nearBottom = point.Y >= clientSize.Height - Corner;

            if ((left && nearTop) || (top && nearLeft)) return HTTOPLEFT;
            if ((right && nearTop) || (top && nearRight)) return HTTOPRIGHT;
            if ((left && nearBottom) || (bottom && nearLeft)) return HTBOTTOMLEFT;
            if ((right && nearBottom) || (bottom && nearRight)) return HTBOTTOMRIGHT;
            if (left) return HTLEFT;
            if (right) return HTRIGHT;
            if (top) return HTTOP;
            return HTBOTTOM;
        }

        /// <summary>Starts the native sizing loop for one of the HT* border codes.</summary>
        public void BeginResize(int hit)
        {
            if (_form == null || hit == 0) return;
            try
            {
                ReleaseCapture();
                SendMessage(_form.Handle, WM_NCLBUTTONDOWN, hit, 0);
            }
            catch { }
        }

        /// <summary>
        /// Answers WM_NCHITTEST for the form itself. Returns true when the message was handled.
        /// </summary>
        public bool HandleNcHitTest(ref Message m)
        {
            if (m.Msg != WM_NCHITTEST) return false;
            int hit = HitTestFromLParam(m.LParam);
            if (hit == 0) return false;
            m.Result = (IntPtr)hit;
            return true;
        }

        /// <summary>Hit test using the packed screen coordinates of a WM_NCHITTEST lParam.</summary>
        public int HitTestFromLParam(IntPtr lParam)
        {
            long packed = lParam.ToInt64();
            int x = (short)(packed & 0xFFFF);
            int y = (short)((packed >> 16) & 0xFFFF);
            return HitTest(new Point(x, y));
        }

        public static Cursor CursorFor(int hit)
        {
            switch (hit)
            {
                case HTLEFT:
                case HTRIGHT:
                    return Cursors.SizeWE;
                case HTTOP:
                case HTBOTTOM:
                    return Cursors.SizeNS;
                case HTTOPLEFT:
                case HTBOTTOMRIGHT:
                    return Cursors.SizeNWSE;
                case HTTOPRIGHT:
                case HTBOTTOMLEFT:
                    return Cursors.SizeNESW;
                default:
                    return Cursors.Default;
            }
        }

        private void OnHostMouseMove(object sender, MouseEventArgs e)
        {
            Control host = sender as Control;
            if (host == null) return;
            Cursor wanted = CursorFor(HitTestAtCursor());
            if (!object.ReferenceEquals(host.Cursor, wanted)) host.Cursor = wanted;
        }

        private void OnHostMouseLeave(object sender, EventArgs e)
        {
            Control host = sender as Control;
            if (host == null) return;
            if (!object.ReferenceEquals(host.Cursor, Cursors.Default)) host.Cursor = Cursors.Default;
        }

        private void OnHostMouseDown(object sender, MouseEventArgs e)
        {
            if (e.Button != MouseButtons.Left) return;
            int hit = HitTestAtCursor();
            if (hit == 0) return;
            BeginResize(hit);
        }
    }

    /// <summary>
    /// Panel used for the content hosts (header/sidebar/content). It behaves like a plain
    /// Panel; ResizeFrame.Attach gives it the resize cursor and starts the native sizing
    /// loop on a mouse down inside the window border. Child windows cover the whole client
    /// area, so the form-level WM_NCHITTEST alone can never see those pixels: the mouse
    /// down forward is what makes border dragging work on this layout.
    /// </summary>
    internal class EdgePanel : Panel
    {
        public EdgePanel()
        {
        }
    }
}
