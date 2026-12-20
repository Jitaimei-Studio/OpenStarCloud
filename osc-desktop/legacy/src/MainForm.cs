using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using WinTimer = System.Windows.Forms.Timer;

namespace OpenStarCloud.Legacy
{
    /// <summary>Main window aligned with the 0.1.x desktop layout (dark sidebar / four status cards).</summary>
    internal sealed class MainForm : Form
    {
        private const int HeaderHeight = 60;
        private const int SidebarWidth = 200;
        // Below this width the sidebar collapses to a 64px icon rail so the content
        // column keeps a usable width on 800x600 / 640x480 class screens.
        private const int NarrowSidebarWidth = 64;
        private const int NarrowSidebarBreakpoint = 760;
        // Card grid: minimum card width and the width below which a single column is used.
        private const int MinimumCardWidth = 220;
        // Exposed strip on the right/bottom edge so WM_NCHITTEST can hit the resize border.
        private const int ResizeGutter = 6;
        private const int NarrowMinimumCardWidth = 300;

        // Design canvas: the layout below is designed at 1024x720 and is re-flowed
        // (never scaled, never cropped) to whatever room the window actually has.
        private const int DesignWidth = 1024;
        private const int DesignHeight = 720;
        // Smallest window we allow; the content re-flows to fit it.
        private const int MinimumWindowWidth = 640;
        private const int MinimumWindowHeight = 480;

        private readonly Settings _settings;
        private readonly bool _legacy;
        private readonly bool _selfTest;
        private readonly bool _startHidden;

        private readonly BackendHost _backend;
        private readonly WinTimer _tick = new WinTimer();
        private readonly WinTimer _copyTimer = new WinTimer();
        private readonly WinTimer _startupCheck = new WinTimer();
        private readonly ToolTip _tip = new ToolTip();

        private NotifyIcon _tray;
        private bool _exiting;
        private bool _balloonShown;
        private bool _loadingStorage;
        private string _lanIp = "";
        private UiButton _copyTarget;
        private string _copyTargetText = "";

        private Label _pillText;
        private Panel _pill;
        private Color _pillColor = Theme.Muted;

        private Label _dot;
        private Label _sidebarState;
        private Label _sidebarPort;

        private Label _cardState;
        private Label _cardUrl;
        private Label _cardBackend;
        private Label _cardMemory;

        private Label _lblLocalUrl;
        private Label _lblLanUrl;
        private Label _lblStorageCount;
        private Label _badgeLan;

        private Label _lblEnabled;
        private Label _lblLegacyNote;

        private Panel _header;
        private Panel _sidebar;
        private Panel _content;
        private Panel _contentInner;
        private UiButton _btnClose;
        private UiButton _btnMinimize;
        private ResizeFrame _resize;

        private Panel _statusCard;
        private PictureBox _sideLogo;
        private Label _sideName;
        private Label _sideVersion;
        private Label _sideData;
        private Label _sideLogs;
        private Label _sideNote;

        private Card[] _statusCards;
        private Label[] _statusValues;
        private Panel _addressCard;
        private Panel _accountCard;
        private Panel _actionsPanel;
        private Panel _storageCard;
        private Label _actionHint;
        private Label _storageSteps;
        private Label _storageTitle;
        private Label _storageHint;
        private Label _storageHint2;
        private bool _narrowSidebar;
        private int _cardColumns;

        private UiButton _navBrowse;
        private UiButton _navStorage;
        private UiButton _navSettings;

        private UiButton _btnStart;
        private UiButton _btnStop;
        private UiButton _btnRestart;
        private UiButton _btnOpen;
        private UiButton _btnOpenLan;
        private UiButton _btnAddStorage;
        private UiButton _btnManageStorage;
        private UiButton _btnRefreshStorage;

        private UiButton _btnCopyLocal;
        private UiButton _btnCopyLan;
        private UiButton _btnCopyUser;
        private UiButton _btnCopyPass;
        private UiButton _btnShowPass;
        private Label _lblPassword;
        private bool _passwordShown;
        private string _adminPassword;

        public MainForm(Settings settings, bool startHidden, bool selfTest)
        {
            _settings = settings;
            _legacy = OsInfo.IsLegacyBackend;
            _selfTest = selfTest;
            _startHidden = startHidden;
            _backend = new BackendHost(_legacy);
            _lanIp = LanUtil.GetLanIp();
            _adminPassword = settings.AdminPassword;

            BuildUi();

            if (!_selfTest)
            {
                BuildTray();
                _backend.Changed += OnBackendChanged;
                Load += OnFormLoad;
                FormClosing += OnFormClosing;

                _tick.Interval = 1500;
                _tick.Tick += delegate { RefreshStatus(); };
                _copyTimer.Interval = 1300;
                _copyTimer.Tick += delegate
                {
                    _copyTimer.Stop();
                    if (_copyTarget != null) _copyTarget.Text = _copyTargetText;
                };
                _startupCheck.Interval = 4000;
                _startupCheck.Tick += delegate { _startupCheck.Stop(); StartupUpdateCheck(); };
            }
        }

        // ------------------------------------------------------------------ UI

        private void BuildUi()
        {
            SuspendLayout();

            Text = AppInfo.WindowTitle;
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.Manual;
            BackColor = Theme.Window;
            Font = Theme.F9;
            Icon = AppIcon.Get();
            DoubleBuffered = true;
            ShowInTaskbar = true;

            _resize = new ResizeFrame(this);

            BuildHeader();
            BuildSidebar();
            BuildContent();

            ApplyStartupBounds();
            LayoutAll();

            ResumeLayout(false);
        }

        private void BuildHeader()
        {
            Panel header = new EdgePanel();
            _header = header;
            header.SetBounds(0, 0, DesignWidth, HeaderHeight);
            header.BackColor = Theme.Header;
            header.MouseDown += DragWindow;
            _resize.AttachCursor(header);
            Controls.Add(header);

            PictureBox logo = new PictureBox();
            logo.Image = AppIcon.Brand;
            logo.SizeMode = PictureBoxSizeMode.Zoom;
            logo.SetBounds(16, 14, 32, 32);
            logo.BackColor = Theme.Header;
            logo.MouseDown += DragWindow;
            header.Controls.Add(logo);

            Label title = new Label();
            title.Text = AppInfo.WindowTitle;
            title.AutoSize = true;
            title.Font = Theme.F12B;
            title.ForeColor = Theme.Text;
            title.BackColor = Theme.Header;
            title.Location = new Point(56, 10);
            title.MouseDown += DragWindow;
            header.Controls.Add(title);

            Label sub = new Label();
            sub.Text = Strings.T("app.desktop") + " " + AppInfo.ClientVersion;
            sub.AutoSize = true;
            sub.Font = Theme.F8;
            sub.ForeColor = Theme.Muted;
            sub.BackColor = Theme.Header;
            sub.Location = new Point(58, 31);
            sub.MouseDown += DragWindow;
            header.Controls.Add(sub);

            _pill = new Panel();
            _pill.SetBounds(DesignWidth - 204, 15, 100, 30);
            _pill.BackColor = Theme.Header;
            _pill.Paint += delegate(object sender, PaintEventArgs e)
            {
                e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
                Rectangle rect = new Rectangle(0, 0, _pill.Width - 1, _pill.Height - 1);
                using (GraphicsPath path = Theme.Round(rect, 14))
                using (SolidBrush fill = new SolidBrush(Color.FromArgb(24, 45, 40)))
                    e.Graphics.FillPath(fill, path);
                using (SolidBrush dot = new SolidBrush(_pillColor))
                    e.Graphics.FillEllipse(dot, 14, 11, 8, 8);
                TextRenderer.DrawText(e.Graphics, _pillText == null ? "" : _pillText.Text, Theme.F8B,
                    new Rectangle(28, 0, 70, _pill.Height), _pillColor,
                    TextFormatFlags.Left | TextFormatFlags.VerticalCenter);
            };
            header.Controls.Add(_pill);

            _pillText = new Label();
            _pillText.Visible = false;
            header.Controls.Add(_pillText);

            UiButton minimize = new UiButton();
            minimize.Text = "\u2014";
            minimize.Font = Theme.F10B;
            minimize.FillColor = Theme.Header;
            minimize.HoverColor = Theme.Selected;
            minimize.SetBounds(DesignWidth - 92, 14, 32, 30);
            minimize.Click += delegate { WindowState = FormWindowState.Minimized; };
            header.Controls.Add(minimize);
            _btnMinimize = minimize;

            UiButton close = new UiButton();
            close.Text = "\u00d7";
            close.Font = Theme.F12B;
            close.FillColor = Theme.Header;
            close.HoverColor = Theme.Red;
            close.SetBounds(DesignWidth - 52, 14, 32, 30);
            close.Click += delegate { Close(); };
            header.Controls.Add(close);
            _btnClose = close;
        }

        private void DragWindow(object sender, MouseEventArgs e)
        {
            if (e.Button != MouseButtons.Left) return;

            // The header also covers the top/left/right resize border; resize wins there.
            if (_resize != null)
            {
                int border = _resize.HitTestAtCursor();
                if (border != 0)
                {
                    _resize.BeginResize(border);
                    return;
                }
            }

            ReleaseCapture();
            SendMessage(Handle, DarkDialog.WM_NCLBUTTONDOWN, DarkDialog.HTCAPTION, 0);
        }

        // ------------------------------------------------------------- window sizing

        /// <summary>
        /// Fits the window into the primary working area (taskbar excluded) and sets the
        /// minimum size. Never makes the window larger than the screen; the content is
        /// re-flowed by LayoutAll instead of being scaled down or clipped.
        /// </summary>
        private void ApplyStartupBounds()
        {
            Rectangle area = Screen.PrimaryScreen.WorkingArea;

            int minWidth = Math.Min(MinimumWindowWidth, area.Width);
            int minHeight = Math.Min(MinimumWindowHeight, area.Height);
            MinimumSize = new Size(minWidth, minHeight);

            int width = Math.Min(DesignWidth, area.Width);
            int height = Math.Min(DesignHeight, area.Height);
            if (width < minWidth) width = minWidth;
            if (height < minHeight) height = minHeight;

            ClientSize = new Size(width, height);
            Location = new Point(
                area.X + Math.Max(0, (area.Width - width) / 2),
                area.Y + Math.Max(0, (area.Height - height) / 2));
        }

        /// <summary>
        /// Single entry point for every resize: the 1024x720 design surface is scaled by
        /// min(1, clientW/1024, clientH/720), centred, and every control is re-applied from
        /// the values recorded at build time (never from its current values).
        /// </summary>
        /// <summary>
        /// Responsive layout entry point: header and sidebar keep their font metrics and
        /// only get repositioned; the content column is re-flowed (cards wrap) and gets a
        /// vertical scrollbar only when it cannot fit. Fonts are never scaled.
        /// </summary>
        private void LayoutAll()
        {
            if (_header == null || _sidebar == null || _content == null || _contentInner == null) return;

            int clientWidth = ClientSize.Width;
            int clientHeight = ClientSize.Height;
            if (clientWidth <= 0 || clientHeight <= 0) return;

            _narrowSidebar = clientWidth < NarrowSidebarBreakpoint;
            int sideWidth = _narrowSidebar ? NarrowSidebarWidth : SidebarWidth;
            int contentWidth = clientWidth - sideWidth;
            if (contentWidth < 200) contentWidth = 200;

            _header.SetBounds(0, 0, clientWidth, HeaderHeight);
            if (_pill != null) _pill.Left = clientWidth - 204;
            if (_btnMinimize != null) _btnMinimize.Left = clientWidth - 92;
            if (_btnClose != null) _btnClose.Left = clientWidth - 52;

            _sidebar.SetBounds(0, HeaderHeight, sideWidth, clientHeight - HeaderHeight);
            LayoutSidebar(sideWidth, clientHeight - HeaderHeight);

            // Leave a 6px gutter on the right/bottom so the resize border stays reachable
            // even when the content column shows a vertical scrollbar.
            int contentHeight = clientHeight - HeaderHeight - ResizeGutter;
            if (contentHeight < 80) contentHeight = Math.Max(80, clientHeight - HeaderHeight);
            _content.SetBounds(sideWidth, HeaderHeight, Math.Max(120, contentWidth - ResizeGutter), contentHeight);
            LayoutContentColumn(Math.Max(120, contentWidth - ResizeGutter), contentHeight);
        }

        private void LayoutSidebar(int width, int height)
        {
            bool narrow = width <= NarrowSidebarWidth;
            _sideLogo.SetBounds(narrow ? (width - 32) / 2 : 16, narrow ? 12 : 20, narrow ? 32 : 40, narrow ? 32 : 40);

            _sideName.Visible = !narrow;
            _sideVersion.Visible = !narrow;
            _sideData.Visible = !narrow;
            _sideLogs.Visible = !narrow;
            _sideNote.Visible = !narrow;
            _sidebarState.Visible = !narrow;
            _sidebarPort.Visible = !narrow;

            if (narrow)
            {
                _statusCard.SetBounds(8, 60, width - 16, 44);
                _dot.Location = new Point((width - 16) / 2 - 6, 12);

                _navBrowse.Text = Strings.T("nav.browseShort");
                _navStorage.Text = Strings.T("nav.storageShort");
                _navSettings.Text = Strings.T("nav.settingsShort");
                _navBrowse.TextAlignLeft = false;
                _navStorage.TextAlignLeft = false;
                _navSettings.TextAlignLeft = false;
                _navBrowse.TextPadding = 0;
                _navStorage.TextPadding = 0;
                _navSettings.TextPadding = 0;
                _navBrowse.SetBounds(8, 116, width - 16, 36);
                _navStorage.SetBounds(8, 158, width - 16, 36);
                _navSettings.SetBounds(8, 200, width - 16, 36);
            }
            else
            {
                _statusCard.SetBounds(12, 96, width - 24, 56);
                _dot.Location = new Point(14, 12);
                _sidebarState.Location = new Point(34, 11);
                _sidebarPort.Location = new Point(34, 31);

                _navBrowse.Text = Strings.T("nav.browse");
                _navStorage.Text = Strings.T("nav.storage");
                _navSettings.Text = Strings.T("nav.settings");
                _navBrowse.TextAlignLeft = true;
                _navStorage.TextAlignLeft = true;
                _navSettings.TextAlignLeft = true;
                _navBrowse.TextPadding = 18;
                _navStorage.TextPadding = 18;
                _navSettings.TextPadding = 18;
                _navBrowse.SetBounds(12, 178, width - 24, 36);
                _navStorage.SetBounds(12, 220, width - 24, 36);
                _navSettings.SetBounds(12, 262, width - 24, 36);

                int dataTop = Math.Max(320, height - 100);
                _sideData.Location = new Point(18, dataTop);
                _sideLogs.Location = new Point(18, dataTop + 26);
                _sideNote.SetBounds(18, Math.Max(dataTop + 50, height - 52), width - 36, Math.Max(30, height - dataTop - 54));
            }
        }

        private void LayoutContentColumn(int width, int height)
        {
            int pad = 16;
            int bar = SystemInformation.VerticalScrollBarWidth;

            int innerWidth = width - pad * 2;
            int total = ArrangeContent(innerWidth);
            bool needBar = total > height;

            if (needBar)
            {
                innerWidth = width - bar - pad * 2;
                total = ArrangeContent(innerWidth);
                _contentInner.SetBounds(0, 0, Math.Max(1, width - bar), Math.Max(total, height));
            }
            else
            {
                _contentInner.SetBounds(0, 0, Math.Max(1, width), Math.Max(total, height));
            }
        }

        /// <summary>Re-flows the content stack for the given inner width; returns total height.</summary>
        private int ArrangeContent(int width)
        {
            int pad = 12;
            int gap = 10;
            int y = pad;

            // Icon mode has less chrome, so it prefers fewer but wider cards; that also
            // keeps 640x480 at a single column instead of squeezing two narrow ones in.
            int minCardWidth = _narrowSidebar ? NarrowMinimumCardWidth : MinimumCardWidth;
            int columns = (width + gap) / (minCardWidth + gap);
            if (columns < 1) columns = 1;
            if (columns > 4) columns = 4;
            _cardColumns = columns;

            int cardWidth = (width - gap * (columns - 1)) / columns;
            int cardHeight = 72;
            for (int i = 0; i < _statusCards.Length; i++)
            {
                int col = i % columns;
                int row = i / columns;
                _statusCards[i].SetBounds(pad + col * (cardWidth + gap), y + row * (cardHeight + gap), cardWidth, cardHeight);
                _statusValues[i].SetBounds(14, 30, Math.Max(40, cardWidth - 28), 26);
            }
            int rows = (_statusCards.Length + columns - 1) / columns;
            y += rows * cardHeight + (rows - 1) * gap + gap;

            _addressCard.SetBounds(pad, y, width, 72);
            LayoutAddressCard(width);
            y += 72 + gap;

            _accountCard.SetBounds(pad, y, width, 96);
            y += 96 + gap;

            int actionsHeight = LayoutActions(width);
            _actionsPanel.SetBounds(pad, y, width, actionsHeight);
            y += actionsHeight + gap;

            int storageHeight = LayoutStorage(width);
            _storageCard.SetBounds(pad, y, width, storageHeight);
            y += storageHeight;

            return y + pad;
        }

        private void LayoutAddressCard(int width)
        {
            int rightPad = 14;
            int copyWidth = 50;
            int copyLeft = Math.Max(120, width - rightPad - copyWidth);
            _btnCopyLocal.SetBounds(copyLeft, 5, copyWidth, 24);
            _btnCopyLan.SetBounds(copyLeft, 37, copyWidth, 24);

            int countWidth = TextRenderer.MeasureText(_lblStorageCount.Text, _lblStorageCount.Font).Width;
            _lblStorageCount.Location = new Point(Math.Max(220, copyLeft - 12 - countWidth), 11);

            int badgeWidth = TextRenderer.MeasureText(_badgeLan.Text, _badgeLan.Font).Width;
            _badgeLan.Location = new Point(Math.Max(120, copyLeft - 12 - badgeWidth), 41);
        }

        private int LayoutActions(int width)
        {
            int[] widths = new int[] { 96, 68, 68, 116, 136 };
            UiButton[] buttons = new UiButton[] { _btnStart, _btnStop, _btnRestart, _btnOpen, _btnOpenLan };

            int x = 0;
            int row = 0;
            for (int i = 0; i < buttons.Length; i++)
            {
                if (x > 0 && x + widths[i] > width)
                {
                    x = 0;
                    row++;
                }
                buttons[i].SetBounds(x, 8 + row * 44, widths[i], 36);
                x += widths[i] + 8;
            }

            int hintWidth = TextRenderer.MeasureText(_actionHint.Text, _actionHint.Font).Width;
            int hintRow = row;
            int hintLeft = x;
            if (hintLeft > 0 && hintLeft + hintWidth > width)
            {
                hintRow++;
                hintLeft = 0;
            }
            _actionHint.Location = new Point(hintLeft, 8 + hintRow * 44 + 10);

            return 8 + (hintRow + 1) * 44;
        }

        private int LayoutStorage(int width)
        {
            int pad = 14;
            int contentWidth = Math.Max(120, width - pad * 2);

            _storageTitle.Location = new Point(pad, 11);
            _lblEnabled.Location = new Point(pad, 30);
            _storageHint.Location = new Point(pad, 60);

            int buttonLeft = pad;
            _btnAddStorage.SetBounds(buttonLeft, 80, 110, 36);
            _btnManageStorage.SetBounds(buttonLeft + 122, 80, 96, 36);
            _btnRefreshStorage.SetBounds(buttonLeft + 230, 80, 70, 36);

            _storageHint2.Location = new Point(pad, 124);

            int stepsHeight = TextRenderer.MeasureText(_storageSteps.Text, _storageSteps.Font,
                new Size(contentWidth, 10000), TextFormatFlags.WordBreak | TextFormatFlags.TextBoxControl).Height;
            if (stepsHeight < 36) stepsHeight = 36;
            _storageSteps.SetBounds(pad, 150, contentWidth, stepsHeight);

            int y = 150 + stepsHeight + 6;
            if (_lblLegacyNote.Visible)
            {
                _lblLegacyNote.Location = new Point(pad, y);
                y += _lblLegacyNote.PreferredHeight + 4;
            }
            return y + pad - 2;
        }

        protected override void OnClientSizeChanged(EventArgs e)
        {
            base.OnClientSizeChanged(e);
            LayoutAll();
        }

        protected override void WndProc(ref Message m)
        {
            if (_resize != null && _resize.HandleNcHitTest(ref m)) return;
            base.WndProc(ref m);
        }

        [System.Runtime.InteropServices.DllImport("user32.dll")]
        private static extern bool ReleaseCapture();

        [System.Runtime.InteropServices.DllImport("user32.dll")]
        private static extern IntPtr SendMessage(IntPtr hWnd, int msg, int wParam, int lParam);

        private void BuildSidebar()
        {
            Panel side = new EdgePanel();
            _sidebar = side;
            side.SetBounds(0, HeaderHeight, SidebarWidth, DesignHeight - HeaderHeight);
            side.BackColor = Theme.Sidebar;
            _resize.Attach(side);
            Controls.Add(side);

            PictureBox logo = new PictureBox();
            logo.Image = AppIcon.Brand;
            logo.SizeMode = PictureBoxSizeMode.Zoom;
            logo.SetBounds(16, 20, 40, 40);
            logo.BackColor = Theme.Sidebar;
            side.Controls.Add(logo);
            _sideLogo = logo;

            Label name = new Label();
            name.Text = "OpenStarCloud";
            name.AutoSize = true;
            name.Font = Theme.F11B;
            name.ForeColor = Theme.Text;
            name.BackColor = Theme.Sidebar;
            name.Location = new Point(64, 22);
            side.Controls.Add(name);
            _sideName = name;

            Label version = new Label();
            version.Text = Strings.T("app.desktop") + " v" + AppInfo.ClientVersion;
            version.AutoSize = true;
            version.Font = Theme.F8;
            version.ForeColor = Theme.Muted;
            version.BackColor = Theme.Sidebar;
            version.Location = new Point(66, 44);
            side.Controls.Add(version);
            _sideVersion = version;

            Card status = new Card();
            status.SetBounds(12, 96, 176, 56);
            side.Controls.Add(status);
            _statusCard = status;

            _dot = new Label();
            _dot.Text = "\u25cf";
            _dot.AutoSize = true;
            _dot.Font = Theme.F10;
            _dot.ForeColor = Theme.Muted;
            _dot.BackColor = Theme.Card;
            _dot.Location = new Point(14, 12);
            status.Controls.Add(_dot);

            _sidebarState = new Label();
            _sidebarState.Text = Strings.T("status.stopped");
            _sidebarState.AutoSize = true;
            _sidebarState.Font = Theme.F9B;
            _sidebarState.ForeColor = Theme.Text;
            _sidebarState.BackColor = Theme.Card;
            _sidebarState.Location = new Point(34, 11);
            status.Controls.Add(_sidebarState);

            _sidebarPort = new Label();
            _sidebarPort.Text = Strings.T("sidebar.port") + " -";
            _sidebarPort.AutoSize = true;
            _sidebarPort.Font = Theme.F8;
            _sidebarPort.ForeColor = Theme.Muted;
            _sidebarPort.BackColor = Theme.Card;
            _sidebarPort.Location = new Point(34, 31);
            status.Controls.Add(_sidebarPort);

            _navBrowse = NavButton(Strings.T("nav.browse"), true);
            _navBrowse.Click += delegate { OpenLocalUrl(); };
            side.Controls.Add(_navBrowse);
            _tip.SetToolTip(_navBrowse, Strings.T("nav.browse"));

            _navStorage = NavButton(Strings.T("nav.storage"), false);
            _navStorage.Click += delegate { OpenStorageManager(); };
            side.Controls.Add(_navStorage);
            _tip.SetToolTip(_navStorage, Strings.T("nav.storage"));

            _navSettings = NavButton(Strings.T("nav.settings"), false);
            _navSettings.Click += delegate { OpenSettings(); };
            side.Controls.Add(_navSettings);
            _tip.SetToolTip(_navSettings, Strings.T("nav.settings"));

            Label data = new Label();
            data.Text = Strings.T("sidebar.openData");
            data.AutoSize = true;
            data.Font = Theme.F9;
            data.ForeColor = Theme.Muted;
            data.BackColor = Theme.Sidebar;
            data.Location = new Point(18, 560);
            data.Cursor = Cursors.Hand;
            data.Click += delegate { OpenDataDir(); };
            side.Controls.Add(data);
            _sideData = data;

            Label logs = new Label();
            logs.Text = Strings.T("sidebar.viewLog");
            logs.AutoSize = true;
            logs.Font = Theme.F9;
            logs.ForeColor = Theme.Muted;
            logs.BackColor = Theme.Sidebar;
            logs.Location = new Point(18, 586);
            logs.Cursor = Cursors.Hand;
            logs.Click += delegate { OpenLog(); };
            side.Controls.Add(logs);
            _sideLogs = logs;

            Label note = new Label();
            note.Text = Strings.T("sidebar.trayNote");
            note.SetBounds(18, 610, 168, 46);
            note.Font = Theme.F8;
            note.ForeColor = Theme.Dim;
            note.BackColor = Theme.Sidebar;
            side.Controls.Add(note);
            _sideNote = note;
        }

        private UiButton NavButton(string text, bool selected)
        {
            UiButton button = new UiButton();
            button.Text = text;
            button.Font = Theme.F9B;
            button.TextAlignLeft = true;
            button.TextPadding = 18;
            button.Radius = 7;
            button.FillColor = selected ? Theme.Selected : Theme.Sidebar;
            button.HoverColor = Theme.Selected;
            button.TextColor = selected ? Theme.Text : Theme.Muted;
            button.SetBounds(12, 178, SidebarWidth - 24, 36);
            return button;
        }

        private void BuildContent()
        {
            Panel content = new EdgePanel();
            _content = content;
            content.SetBounds(SidebarWidth, HeaderHeight, DesignWidth - SidebarWidth, DesignHeight - HeaderHeight);
            content.BackColor = Theme.Window;
            content.AutoScroll = true;
            _resize.Attach(content);
            Controls.Add(content);

            Panel inner = new EdgePanel();
            _contentInner = inner;
            inner.BackColor = Theme.Window;
            inner.SetBounds(0, 0, DesignWidth - SidebarWidth, DesignHeight - HeaderHeight);
            content.Controls.Add(inner);

            _statusCards = new Card[4];
            _statusValues = new Label[4];
            _statusValues[0] = InfoCard(0, Strings.T("card.state"), Strings.T("status.stopped"), Theme.F11B);
            _statusValues[1] = InfoCard(1, Strings.T("card.address"), "-", Theme.F9);
            _statusValues[2] = InfoCard(2, Strings.T("card.backend"), _backend.Version, Theme.F9);
            _statusValues[3] = InfoCard(3, Strings.T("card.memory"), "-", Theme.F11B);
            _cardState = _statusValues[0];
            _cardUrl = _statusValues[1];
            _cardBackend = _statusValues[2];
            _cardMemory = _statusValues[3];

            Card address = new Card();
            address.SetBounds(16, 108, 780, 72);
            inner.Controls.Add(address);
            _addressCard = address;

            AddLabel(address, Strings.T("addr.local"), 14, 11, Theme.F8, Theme.Muted);
            _lblLocalUrl = AddLabel(address, "-", 56, 8, Theme.F9, Theme.Text);
            _btnCopyLocal = SmallButton(address, Strings.T("copy"), 366, 5, 50, 24);
            _btnCopyLocal.Click += delegate { CopyText(_lblLocalUrl.Text, _btnCopyLocal); };

            _lblStorageCount = AddLabel(address, Strings.Format("addr.storageCount", 0), 640, 11, Theme.F8, Theme.Muted);

            AddLabel(address, Strings.T("addr.lan"), 14, 43, Theme.F8, Theme.Muted);
            _lblLanUrl = AddLabel(address, "-", 56, 40, Theme.F9, Theme.Text);
            _btnCopyLan = SmallButton(address, Strings.T("copy"), 366, 37, 50, 24);
            _btnCopyLan.Click += delegate { CopyText(_lblLanUrl.Text, _btnCopyLan); };

            _badgeLan = AddLabel(address, Strings.T("addr.localOnly"), 432, 41, Theme.F8, Theme.Muted);

            Card account = new Card();
            account.SetBounds(16, 192, 780, 96);
            inner.Controls.Add(account);
            _accountCard = account;

            AddLabel(account, Strings.T("account.title"), 14, 11, Theme.F8, Theme.Muted);
            AddLabel(account, Strings.T("account.user"), 14, 40, Theme.F9, Theme.Muted);
            AddLabel(account, AppInfo.AdminUser, 62, 38, Theme.F9B, Theme.Text);
            _btnCopyUser = SmallButton(account, Strings.T("copy"), 112, 36, 50, 24);
            _btnCopyUser.Click += delegate { CopyText(AppInfo.AdminUser, _btnCopyUser); };

            AddLabel(account, Strings.T("account.password"), 184, 40, Theme.F9, Theme.Muted);
            _lblPassword = AddLabel(account, "\u2022\u2022\u2022\u2022\u2022\u2022", 228, 39, Theme.F9B, Theme.Text);
            _btnShowPass = SmallButton(account, Strings.T("account.show"), 288, 36, 50, 24);
            _btnShowPass.Click += delegate { TogglePassword(); };
            _btnCopyPass = SmallButton(account, Strings.T("copy"), 346, 36, 50, 24);
            _btnCopyPass.Click += delegate { CopyText(_adminPassword, _btnCopyPass); };

            AddLabel(account, Strings.T("account.hint"), 14, 70, Theme.F8, Theme.Dim);

            Panel actions = new Panel();
            actions.SetBounds(16, 300, 780, 52);
            actions.BackColor = Theme.Window;
            inner.Controls.Add(actions);
            _actionsPanel = actions;

            _btnStart = ActionButton(actions, Strings.T("action.start"), 0, 8, 96, false);
            _btnStart.Click += delegate { StartBackend(); };
            _btnStop = ActionButton(actions, Strings.T("action.stop"), 104, 8, 68, false);
            _btnStop.Click += delegate { StopBackend(); };
            _btnRestart = ActionButton(actions, Strings.T("action.restart"), 180, 8, 68, false);
            _btnRestart.Click += delegate { RestartBackend(); };
            _btnOpen = ActionButton(actions, Strings.T("action.open"), 256, 8, 116, true);
            _btnOpen.Click += delegate { OpenLocalUrl(); };
            _btnOpenLan = ActionButton(actions, Strings.T("action.openLan"), 380, 8, 136, true);
            _btnOpenLan.Click += delegate { OpenLanUrl(); };

            Label hint = new Label();
            hint.Text = Strings.T("action.hint");
            hint.AutoSize = true;
            hint.Font = Theme.F8;
            hint.ForeColor = Theme.Dim;
            hint.BackColor = Theme.Window;
            hint.Location = new Point(560, 20);
            actions.Controls.Add(hint);
            _actionHint = hint;

            Card storage = new Card();
            storage.SetBounds(16, 364, 780, 278);
            inner.Controls.Add(storage);
            _storageCard = storage;

            _storageTitle = AddLabel(storage, Strings.T("storage.title"), 14, 11, Theme.F9B, Theme.Text);
            _lblEnabled = AddLabel(storage, Strings.T("storage.enabledZero"), 14, 36, Theme.F14B, Theme.Green);
            _storageHint = AddLabel(storage, Strings.T("storage.hint"), 14, 60, Theme.F8, Theme.Muted);

            _btnAddStorage = ActionButton(storage, Strings.T("storage.add"), 14, 88, 110, true);
            _btnAddStorage.Click += delegate { AddStorage(); };

            _btnManageStorage = ActionButton(storage, Strings.T("storage.manage"), 136, 88, 96, false);
            _btnManageStorage.Click += delegate { OpenStorageManager(); };

            _btnRefreshStorage = ActionButton(storage, Strings.T("storage.refresh"), 244, 88, 70, false);
            _btnRefreshStorage.Click += delegate { RefreshStorage(true); };

            _storageHint2 = AddLabel(storage, Strings.T("storage.hint2"), 14, 124, Theme.F8, Theme.Dim);

            Label steps = new Label();
            steps.Text = Strings.T("storage.steps");
            steps.SetBounds(14, 172, 700, 70);
            steps.Font = Theme.F8;
            steps.ForeColor = Theme.Muted;
            steps.BackColor = Theme.Card;
            storage.Controls.Add(steps);
            _storageSteps = steps;

            _lblLegacyNote = AddLabel(storage, Strings.T("storage.legacyNote"), 14, 246, Theme.F8, Theme.Orange);
            _lblLegacyNote.Visible = _legacy;

            // Storage management talks to /api/admin/storage/*; an older backend that does
            // not ship those routes answers 404/501 and the service reports it in plain text
            // (see StorageService), so the buttons stay usable on every backend.
        }

        private Label InfoCard(int index, string caption, string value, Font valueFont)
        {
            Card card = new Card();
            card.SetBounds(16, 16, 186, 76);
            _contentInner.Controls.Add(card);
            _statusCards[index] = card;

            AddLabel(card, caption, 14, 11, Theme.F8, Theme.Muted);
            Label label = AddLabel(card, value, 14, 30, valueFont, Theme.Text);
            label.AutoSize = false;
            label.SetBounds(14, 30, 160, 26);
            label.AutoEllipsis = true;
            return label;
        }

        private Label AddLabel(Control parent, string text, int x, int y, Font font, Color color)
        {
            Label label = new Label();
            label.Text = text;
            label.AutoSize = true;
            label.Font = font;
            label.ForeColor = color;
            label.BackColor = parent is Card ? Theme.Card : parent.BackColor;
            label.Location = new Point(x, y);
            parent.Controls.Add(label);
            return label;
        }

        private UiButton SmallButton(Control parent, string text, int x, int y, int width, int height)
        {
            UiButton button = new UiButton();
            button.Text = text;
            button.Font = Theme.F8;
            button.SetBounds(x, y, width, height);
            parent.Controls.Add(button);
            return button;
        }

        private UiButton ActionButton(Control parent, string text, int x, int y, int width, bool primary)
        {
            UiButton button = new UiButton();
            button.Text = text;
            button.Font = Theme.F9B;
            button.SetBounds(x, y, width, 36);
            if (primary)
            {
                button.FillColor = Theme.Accent;
                button.HoverColor = Theme.AccentHover;
                button.TextColor = Color.White;
            }
            else
            {
                button.DrawBorder = true;
            }
            parent.Controls.Add(button);
            return button;
        }

        // ------------------------------------------------------------------ tray & lifecycle

        private void BuildTray()
        {
            ContextMenuStrip menu = new ContextMenuStrip();
            menu.Font = Theme.F9;

            ToolStripMenuItem show = new ToolStripMenuItem(Strings.T("tray.show"));
            show.Font = Theme.F9B;
            show.Click += delegate { ShowFromTray(); };
            menu.Items.Add(show);

            ToolStripMenuItem open = new ToolStripMenuItem(Strings.T("tray.open"));
            open.Click += delegate { OpenLocalUrl(); };
            menu.Items.Add(open);

            menu.Items.Add(new ToolStripSeparator());

            ToolStripMenuItem start = new ToolStripMenuItem(Strings.T("tray.start"));
            start.Click += delegate { StartBackend(); };
            menu.Items.Add(start);

            ToolStripMenuItem stop = new ToolStripMenuItem(Strings.T("tray.stop"));
            stop.Click += delegate { StopBackend(); };
            menu.Items.Add(stop);

            ToolStripMenuItem restart = new ToolStripMenuItem(Strings.T("tray.restart"));
            restart.Click += delegate { RestartBackend(); };
            menu.Items.Add(restart);

            menu.Items.Add(new ToolStripSeparator());

            ToolStripMenuItem settings = new ToolStripMenuItem(Strings.T("tray.settings"));
            settings.Click += delegate { OpenSettings(); };
            menu.Items.Add(settings);

            ToolStripMenuItem exit = new ToolStripMenuItem(Strings.T("tray.exit"));
            exit.Click += delegate
            {
                _exiting = true;
                Close();
            };
            menu.Items.Add(exit);

            _tray = new NotifyIcon();
            _tray.Icon = AppIcon.GetSmall();
            _tray.Text = AppInfo.ProductName;
            _tray.ContextMenuStrip = menu;
            _tray.Visible = true;
            _tray.DoubleClick += delegate { ShowFromTray(); };
        }

        private void OnFormLoad(object sender, EventArgs e)
        {
            if (_startHidden)
            {
                WindowState = FormWindowState.Minimized;
                ShowInTaskbar = false;
                Hide();
            }

            _lblLocalUrl.Text = LocalUrl;
            _lblLanUrl.Text = LanUrl;
            RefreshLanBadge();
            StartBackend();
            _tick.Start();
            _startupCheck.Start();
            RefreshStatus();
        }

        private void OnBackendChanged(object sender, EventArgs e)
        {
            if (IsDisposed) return;
            try
            {
                if (!IsHandleCreated) return;
                BeginInvoke(new EventHandler(delegate
                {
                    RefreshStatus();
                    if (_passwordShown) _lblPassword.Text = _adminPassword;
                    if (_backend.State == BackendHost.StateRunning) RefreshStorage(false);
                }));
            }
            catch { }
        }

        private void OnFormClosing(object sender, FormClosingEventArgs e)
        {
            if (!_exiting && e.CloseReason == CloseReason.UserClosing)
            {
                e.Cancel = true;
                Hide();
                if (!_balloonShown && _tray != null)
                {
                    _balloonShown = true;
                    _tray.ShowBalloonTip(3000, Strings.T("tray.balloon.title"), Strings.T("tray.balloon.text"), ToolTipIcon.Info);
                }
                return;
            }

            _exiting = true;
            _backend.Stop();
            if (_tray != null)
            {
                _tray.Visible = false;
                _tray.Dispose();
                _tray = null;
            }
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                _tick.Dispose();
                _copyTimer.Dispose();
                _startupCheck.Dispose();
                _tip.Dispose();
                if (_tray != null)
                {
                    _tray.Visible = false;
                    _tray.Dispose();
                    _tray = null;
                }
                _backend.Stop();
            }
            base.Dispose(disposing);
        }

        private void ShowFromTray()
        {
            Show();
            ShowInTaskbar = true;
            WindowState = FormWindowState.Normal;
            Activate();
            BringToFront();
        }

        // ------------------------------------------------------------------ backend

        private void StartBackend()
        {
            int port = _settings.Port;
            if (!PortUtil.IsFree(port))
            {
                string tried;
                int found = PortUtil.FindFree(out tried);
                if (found == 0)
                {
                    Logger.Error("未找到可用端口，已尝试 9178-9198：" + tried);
                    ShowError(Strings.T("error.noPort"));
                    return;
                }
                Logger.Info("端口 " + port + " 被占用，改用 " + found);
                port = found;
                _settings.Port = found;
                _settings.Save();
            }

            _backend.Start(port, _settings.EffectiveDataDir);
            _lblLocalUrl.Text = LocalUrl;
            RefreshStatus();
        }

        private void StopBackend()
        {
            _backend.Stop();
            RefreshStatus();
        }

        private void RestartBackend()
        {
            _backend.Stop();
            StartBackend();
        }

        private void RefreshStatus()
        {
            bool running = _backend.State == BackendHost.StateRunning
                && NetUtil.PortOpen("127.0.0.1", _backend.Port > 0 ? _backend.Port : _settings.Port, 400);

            string stateText;
            Color color;
            if (running)
            {
                stateText = Strings.T("status.running");
                color = Theme.Green;
            }
            else if (_backend.State == BackendHost.StateStarting)
            {
                stateText = Strings.T("status.starting");
                color = Theme.Orange;
            }
            else if (_backend.State == BackendHost.StateError)
            {
                stateText = Strings.T("status.error");
                color = Theme.Red;
            }
            else
            {
                stateText = Strings.T("status.stopped");
                color = Theme.Muted;
            }

            _pillColor = color;
            if (_pillText != null) _pillText.Text = stateText;
            if (_pill != null) _pill.Invalidate();

            if (_dot != null)
            {
                _dot.ForeColor = color;
                _sidebarState.Text = stateText;
                _sidebarState.ForeColor = color;
            }

            _cardState.Text = stateText;
            _cardState.ForeColor = color;

            _sidebarPort.Text = Strings.T("sidebar.port") + " " + (_backend.Port > 0 ? _backend.Port.ToString() : _settings.Port.ToString());
            _lblLocalUrl.Text = LocalUrl;
            _lblLanUrl.Text = LanUrl;
            _cardUrl.Text = running ? _backend.Url : LocalUrl;
            _cardBackend.Text = _backend.Version;
            _cardMemory.Text = running ? (_backend.MemoryMb + " MB") : "-";

            if (running && _backend.AdminPassword != _adminPassword)
            {
                _adminPassword = _backend.AdminPassword;
                _settings.AdminPassword = _adminPassword;
                _settings.Save();
                if (_passwordShown) _lblPassword.Text = _adminPassword;
            }

            _btnStart.Enabled = !running && _backend.State != BackendHost.StateStarting;
            _btnStop.Enabled = running || _backend.State == BackendHost.StateStarting;
            _btnRestart.Enabled = true;
            _btnOpen.Enabled = running;
            _btnOpenLan.Enabled = running && _lanIp.Length > 0;
            _btnAddStorage.Enabled = running;
            _btnManageStorage.Enabled = running;
            _btnRefreshStorage.Enabled = running;
        }

        // ------------------------------------------------------------------ actions

        private void OpenLocalUrl()
        {
            if (_backend.State != BackendHost.StateRunning)
            {
                ShowInfo(Strings.T("error.openLocal"));
                return;
            }
            Browser.Open(_backend.Url);
        }

        private void OpenLanUrl()
        {
            if (_lanIp.Length == 0)
            {
                ShowInfo(Strings.T("error.noLan"));
                return;
            }
            if (_backend.State != BackendHost.StateRunning) return;
            Browser.Open(LanUrl);
        }

        private void OpenDataDir()
        {
            try
            {
                string dir = _settings.EffectiveDataDir;
                Directory.CreateDirectory(dir);
                Process.Start("explorer.exe", "\"" + dir + "\"");
            }
            catch (Exception ex)
            {
                Logger.Warn("打开数据目录失败：" + ex.Message);
            }
        }

        private void OpenLog()
        {
            try
            {
                string log = _legacy
                    ? Path.Combine(_settings.EffectiveDataDir, "openlist.log")
                    : Path.Combine(_settings.EffectiveDataDir, "openlist.log");
                if (!File.Exists(log)) log = Logger.LogFile;
                if (!File.Exists(log))
                {
                    ShowInfo(Strings.T("error.noLog"));
                    return;
                }
                Process.Start("notepad.exe", "\"" + log + "\"");
            }
            catch (Exception ex)
            {
                Logger.Warn("打开日志失败：" + ex.Message);
            }
        }

        private void OpenSettings()
        {
            string oldLanguage = _settings.Language;
            int oldPort = _settings.Port;
            string oldDir = _settings.EffectiveDataDir;
            bool oldAuto = _settings.AutoStart;

            using (SettingsForm form = new SettingsForm(_settings, _legacy))
            {
                if (form.ShowDialog(this) != DialogResult.OK) return;
            }

            if (_settings.AutoStart != oldAuto) AutoStart.Apply(_settings.AutoStart);

            if (_settings.Port != oldPort || _settings.EffectiveDataDir != oldDir)
            {
                _lblLocalUrl.Text = LocalUrl;
                RestartBackend();
            }

            if (_settings.Language != oldLanguage)
            {
                DialogResult result = MessageBox.Show(this, Strings.T("lang.restart.text"),
                    Strings.T("lang.restart.title"), MessageBoxButtons.YesNo, MessageBoxIcon.Question);
                if (result == DialogResult.Yes) RestartApp();
            }
        }

        private void OpenStorageManager()
        {
            if (_backend.State != BackendHost.StateRunning)
            {
                ShowInfo(Strings.T("error.openLocal"));
                return;
            }
            using (StorageForm form = new StorageForm(_backend.Url))
            {
                form.Changed += delegate { RefreshStorage(false); };
                form.ShowDialog(this);
            }
            RefreshStorage(true);
        }

        private void AddStorage()
        {
            if (_backend.State != BackendHost.StateRunning) return;

            using (FolderBrowserDialog dialog = new FolderBrowserDialog())
            {
                dialog.Description = Strings.T("storage.addTitle");
                dialog.ShowNewFolderButton = true;
                if (dialog.ShowDialog(this) != DialogResult.OK) return;

                string folder = dialog.SelectedPath;
                string error = "";
                AdminApi.SetBase(_backend.Url);
                Cursor = Cursors.WaitCursor;
                bool ok = StorageService.CreateLocal(folder, out error);
                Cursor = Cursors.Default;

                if (!ok)
                {
                    ShowError(AdminApi.Unsupported ? error : Strings.T("storage.createFailed") + error);
                    return;
                }
                RefreshStorage(true);
            }
        }

        private void RefreshStorage(bool manual)
        {
            if (_loadingStorage) return;
            if (_backend.State != BackendHost.StateRunning) return;

            _loadingStorage = true;
            Thread thread = new Thread(delegate()
            {
                AdminApi.SetBase(_backend.Url);
                bool ok = StorageService.Load();
                int count = StorageService.EnabledCount;
                string error = StorageService.LastError;
                try
                {
                    if (!IsDisposed && IsHandleCreated)
                    {
                        BeginInvoke(new EventHandler(delegate
                        {
                            _loadingStorage = false;
                            if (ok)
                            {
                                _lblEnabled.Text = count == 0
                                    ? Strings.T("storage.enabledZero")
                                    : Strings.Format("storage.enabledCount", count);
                                _lblStorageCount.Text = Strings.Format("addr.storageCount", count);
                            }
                            else if (manual)
                            {
                                ShowError(AdminApi.Unsupported ? error : Strings.T("storage.loadFailed") + error);
                            }
                        }));
                    }
                }
                catch { }
            });
            thread.IsBackground = true;
            thread.Name = "osc-legacy-storage";
            thread.Start();
        }

        private void TogglePassword()
        {
            _passwordShown = !_passwordShown;
            _lblPassword.Text = _passwordShown ? _adminPassword : "••••••";
            _btnShowPass.Text = _passwordShown ? Strings.T("account.hide") : Strings.T("account.show");
        }

        private void CopyText(string text, UiButton button)
        {
            if (string.IsNullOrEmpty(text) || text == "-") return;
            try { Clipboard.SetText(text); }
            catch (Exception ex)
            {
                Logger.Warn("复制失败：" + ex.Message);
                return;
            }
            _copyTarget = button;
            _copyTargetText = button.Text;
            button.Text = Strings.T("copied");
            _copyTimer.Stop();
            _copyTimer.Start();
        }

        // ------------------------------------------------------------------ update

        private void StartupUpdateCheck()
        {
            if (_selfTest) return;
            UpdateChecker.CheckAsync(delegate(object sender, UpdateEventArgs e)
            {
                if (IsDisposed) return;
                if (e.Info == null || !e.Info.Ok || !e.Info.IsNewer) return;

                TimeSpan since = DateTime.Now - new DateTime(_settings.UpdatePromptTicks);
                if (_settings.UpdatePromptCode == e.Info.VersionCode && since.TotalHours < 24) return;

                try
                {
                    BeginInvoke(new EventHandler(delegate
                    {
                        if (IsDisposed) return;
                        using (UpdateForm form = new UpdateForm(e.Info))
                        {
                            form.ShowDialog(this);
                        }
                        _settings.UpdatePromptTicks = DateTime.Now.Ticks;
                        _settings.UpdatePromptCode = e.Info.VersionCode;
                        _settings.Save();
                    }));
                }
                catch { }
            });
        }

        private void RestartApp()
        {
            try { Process.Start(AppInfo.ExePath, "--restart"); }
            catch (Exception ex) { Logger.Error("重启应用失败：" + ex.Message); }
            _exiting = true;
            Application.Exit();
        }

        // ------------------------------------------------------------------ helpers

        private void RefreshLanBadge()
        {
            if (_lanIp.Length > 0)
            {
                _badgeLan.Text = Strings.T("addr.lanOk");
                _badgeLan.ForeColor = Theme.Green;
            }
            else
            {
                _badgeLan.Text = Strings.T("addr.localOnly");
                _badgeLan.ForeColor = Theme.Muted;
            }
        }

        private string LocalUrl
        {
            get { return "http://127.0.0.1:" + _settings.Port; }
        }

        private string LanUrl
        {
            get { return _lanIp.Length == 0 ? "-" : "http://" + _lanIp + ":" + _settings.Port; }
        }

        private static void ShowInfo(string text)
        {
            MessageBox.Show(text, Strings.T("error.title"), MessageBoxButtons.OK, MessageBoxIcon.Information);
        }

        private static void ShowError(string text)
        {
            MessageBox.Show(text, Strings.T("error.title"), MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }

        internal string DumpDiagnostics()
        {
            StringBuilder sb = new StringBuilder();
            sb.AppendLine("main.backend=" + (_legacy ? "legacy" : "go"));
            sb.AppendLine("main.sidebar=" + Bool(_navBrowse != null && _navStorage != null && _navSettings != null));
            sb.AppendLine("main.statusCards=" + Bool(_cardState != null && _cardUrl != null && _cardBackend != null && _cardMemory != null));
            sb.AppendLine("main.addressCard=" + Bool(_lblLocalUrl != null && _lblLanUrl != null));
            sb.AppendLine("main.accountCard=" + Bool(_lblPassword != null));
            sb.AppendLine("main.storageCard=" + Bool(_lblEnabled != null));
            sb.AppendLine("main.port=" + _settings.Port);
            sb.AppendLine("main.legacyBackend=" + Bool(_legacy));
            sb.AppendLine("main.border=" + (FormBorderStyle == FormBorderStyle.None ? "none" : FormBorderStyle.ToString()));
            sb.AppendLine("main.resizeFrame=" + Bool(_resize != null));
            sb.AppendLine("main.resizable=" + Bool(FormBorderStyle == FormBorderStyle.None && _resize != null));
            sb.AppendLine("main.hitTest=wm_nchittest");
            sb.AppendLine("main.minSize=" + MinimumSize.Width + "x" + MinimumSize.Height);
            sb.AppendLine("main.clientSize=" + ClientSize.Width + "x" + ClientSize.Height);
            sb.AppendLine("main.designSize=" + DesignWidth + "x" + DesignHeight);
            sb.AppendLine("main.canvasSize=" + DesignWidth + "x" + DesignHeight);
            sb.AppendLine("main.sidebarWidth=" + (_sidebar == null ? "-" : _sidebar.Width.ToString()));
            sb.AppendLine("main.contentWidth=" + (_content == null ? "-" : _content.Width.ToString()));
            sb.AppendLine("main.sidebarMode=" + (_narrowSidebar ? "narrow" : "full"));
            sb.AppendLine("main.cardColumns=" + _cardColumns);
            sb.AppendLine("main.cards=" + CardBounds());
            sb.AppendLine("main.bodyFont=" + Theme.F9.SizeInPoints.ToString("0.##"));
            sb.AppendLine("main.rollBodyFont=" + RollBodyFont());
            sb.AppendLine("main.scrollBars=vertical-only-in-content");
            sb.AppendLine("main.hScroll=" + Bool(HorizontalScroll.Visible));
            sb.AppendLine("main.contentHScroll=" + Bool(_content != null && _content.HorizontalScroll.Visible));
            sb.AppendLine("main.contentVScroll=" + Bool(_content != null && _content.VerticalScroll.Visible));
            sb.AppendLine("main.workingArea=" + Screen.PrimaryScreen.WorkingArea.Width + "x" + Screen.PrimaryScreen.WorkingArea.Height);
            sb.AppendLine("main.fitsWorkingArea=" + Bool(ClientSize.Width <= Screen.PrimaryScreen.WorkingArea.Width
                && ClientSize.Height <= Screen.PrimaryScreen.WorkingArea.Height));
            sb.AppendLine("main.minFitsWorkingArea=" + Bool(MinimumSize.Width <= Screen.PrimaryScreen.WorkingArea.Width
                && MinimumSize.Height <= Screen.PrimaryScreen.WorkingArea.Height));
            sb.AppendLine("main.storageButtons=" + Btn(_btnAddStorage) + "," + Btn(_btnManageStorage) + "," + Btn(_btnRefreshStorage));
            sb.AppendLine("main.sidebarClient=" + ClientBounds(_sidebar));
            sb.AppendLine("main.contentClient=" + ClientBounds(_content));
            sb.AppendLine("main.headerClient=" + ClientBounds(_header));
            sb.AppendLine("main.closeButtonClient=" + ClientBounds(_btnClose));
            return sb.ToString();
        }

        /// <summary>Status card bounds, for the responsive-layout diagnostics.</summary>
        private string CardBounds()
        {
            if (_statusCards == null) return "-";
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < _statusCards.Length; i++)
            {
                if (_statusCards[i] == null) continue;
                if (sb.Length > 0) sb.Append(" | ");
                Control card = _statusCards[i];
                sb.Append(card.Left + "," + card.Top + "," + card.Width + "x" + card.Height);
            }
            return sb.ToString();
        }

        private string RollBodyFont()
        {
            if (_lblLocalUrl == null || _lblLocalUrl.Font == null) return "-";
            return _lblLocalUrl.Font.SizeInPoints.ToString("0.##");
        }

        /// <summary>Absolute client-area bounds of a control.</summary>
        private string ClientBounds(Control control)
        {
            if (control == null) return "-";
            int left = control.Left;
            int top = control.Top;
            Control parent = control.Parent;
            while (parent != null && parent != this)
            {
                left += parent.Left;
                top += parent.Top;
                parent = parent.Parent;
            }
            return left + "," + top + "," + (left + control.Width) + "x" + (top + control.Height);
        }

        private static string Btn(UiButton button)
        {
            return button == null ? "missing" : (button.Enabled ? "enabled" : "disabled");
        }

        private static string Bool(bool value)
        {
            return value ? "true" : "false";
        }
    }
}
