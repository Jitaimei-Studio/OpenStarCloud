using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Navigation;
using System.Windows.Shapes;
using System.Windows.Shell;
using System.Windows.Threading;

namespace OpenStarCloud
{
    internal sealed class MainWindow : Window
    {
        private readonly BackendManager _backend = new BackendManager();
        private readonly DispatcherTimer _timer;
        private DispatcherTimer _initWatchdog;
        private TrayHost _tray;

        private Grid _pageHome;
        private Grid _pageMounts;
        private Grid _pageSettings;
        private WebBrowser _browser;
        private Border _webOverlay;
        private TextBlock _overlayTitle;
        private TextBlock _overlayText;
        private Button _btnOverlayStart;

        private Border _toast;
        private TextBlock _toastText;
        private DispatcherTimer _toastTimer;
        private System.Drawing.Icon _appIconLarge;
        private System.Drawing.Icon _appIconSmall;
        private DispatcherTimer _iconTimer;
        private int _iconTicks;

        private StackPanel _mountList;
        private Button _btnNavMounts;
        private Button _btnAddStorage;
        private Button _btnRefreshStorages;
        private TextBlock _lblMountSummary;
        private bool _storagesLoaded;
        private bool _hasEnabledStorage;
        private bool _storagesRefreshing;
        private int _storageCount;
        private string _storageError = "";
        private bool _autoAddTriggered;
        private bool _dialogShotTriggered;
        private int _pageIndex;
        private OverlayAction _overlayAction;

        private enum OverlayAction
        {
            None,
            Start,
            Retry,
            AddStorage,
            ManageStorages,
            RefreshStorages
        }

        private Border _titlePill;
        private TextBlock _lblTitleState;
        private Ellipse _dot;
        private Ellipse _sideDot;
        private TextBlock _lblStateText;
        private TextBlock _lblSideState;
        private TextBlock _lblSidePort;
        private TextBlock _lblAddress;
        private TextBlock _lblLocalUrl;
        private TextBlock _lblLanUrl;
        private TextBlock _lblLanHint;
        private TextBlock _lanPillText;
        private Border _lanPill;
        private Button _btnCopyLocal;
        private Button _btnCopyLan;
        private string _lanIp = "";
        private bool _lanProbeRunning;
        private TextBlock _lblVersion;
        private TextBlock _lblMemory;
        private TextBlock _lblWebStatus;
        private TextBlock _lblAboutBackend;
        private TextBlock _lblUpdateStatus;
        private TextBlock _lblPortHint;
        private TextBox _txtPort;
        private Button _btnStart;
        private Button _btnStop;
        private Button _btnRestart;
        private Button _btnOpen;
        private Button _btnOpenLan;
        private TextBlock _lblAccountPassword;
        private Button _btnShowPassword;
        private bool _showPassword;
        private TextBlock _lblStorageSummary;
        private TextBlock _lblStorageState;
        private TextBlock _lblStorageDetail;
        private Button _btnStorageAdd;
        private Button _btnStorageManage;
        private bool _openBrowserWhenReady;
        private bool _openLanWhenReady;
        private Button _btnAutoStart;
        private Button _btnPortSave;
        private Button _btnCheckUpdate;
        private Button _btnUpdateOpen;
        private Button _btnNavHome;
        private Button _btnNavSettings;
        private Ellipse _updateDot;
        private UpdateState _updateState;
        private UpdateInfo _latestUpdate;
        private bool _checkingUpdate;
        private bool _updateTestRunning;
        private UpdateProgressWindow _updateProgress;
        private int _updateCheckId;

        private bool _exiting;
        private bool _webLoaded;
        private string _updateUrl = "";
        private bool _langReady;
        private bool _themeReady;
        private ScrollViewer _settingsScroll;
        private TextBox _logPreview;
        private readonly bool _startMinimized;
        private readonly bool _openSettings;
        private readonly bool _demoTray;
        private readonly string _screenshotPath;
        private readonly string _trayShotPath;
        private readonly bool _shotExit;
        private int _tick;

        public MainWindow(bool startMinimized, bool openSettings, bool demoTray, string screenshotPath, string trayShotPath, bool shotExit)
        {
            _startMinimized = startMinimized;
            _openSettings = openSettings;
            _demoTray = demoTray;
            _screenshotPath = screenshotPath;
            _trayShotPath = trayShotPath;
            _shotExit = shotExit;
            _updateState = UpdateState.Load();

            Title = AppInfo.ProductTitle;
            Width = 1240;
            Height = 820;
            MinWidth = 1000;
            MinHeight = 680;
            // 1240x820 does not fit a 1366x768 or 1024x600 work area; clamp the startup
            // size (and the minimum) to the work area so the window is never cut off.
            Rect workArea = SystemParameters.WorkArea;
            if (workArea.Width > 0 && workArea.Height > 0)
            {
                if (Width > workArea.Width) Width = workArea.Width;
                if (Height > workArea.Height) Height = workArea.Height;
                if (MinWidth > workArea.Width) MinWidth = workArea.Width;
                if (MinHeight > workArea.Height) MinHeight = workArea.Height;
            }
            WindowStartupLocation = WindowStartupLocation.CenterScreen;
            WindowStyle = WindowStyle.None;
            ResizeMode = ResizeMode.CanResize;
            Background = Ui.BgGradient;
            FontFamily = Ui.Font;
            Foreground = Ui.Text;
            UseLayoutRounding = true;
            SnapsToDevicePixels = true;
            ShowInTaskbar = !startMinimized;
            try { Icon = Ui.LoadIconSource("OpenStarCloud.Resources.app.ico"); } catch { }
            try { TextOptions.SetTextFormattingMode(this, TextFormattingMode.Display); } catch { }

            ApplyWindowChrome();
            BuildUi();
            Strings.Apply(this);
            Theme.Changed += delegate { Dispatcher.BeginInvoke(new Action(RebuildForTheme)); };

            _backend.StateChanged += OnBackendStateChanged;
            _backend.Ready += OnBackendReady;
            _backend.VersionChanged += OnBackendVersionChanged;
            Initializer.Completed += OnInitializerCompleted;

            _tray = new TrayHost();
            _tray.OpenRequested += delegate { Dispatcher.BeginInvoke(new Action(delegate { OpenExternal(); })); };
            _tray.SettingsRequested += delegate { Dispatcher.BeginInvoke(new Action(delegate { ShowFromTray(); ShowPage(2); })); };
            _tray.OpenDataRequested += delegate { AppPaths.OpenInExplorer(AppPaths.DataDir); };
            _tray.RestartRequested += delegate
            {
                Dispatcher.BeginInvoke(new Action(delegate
                {
                    ShowFromTray();
                    ThreadPool.QueueUserWorkItem(delegate { _backend.Restart(); });
                }));
            };
            _tray.ExitRequested += delegate { Dispatcher.BeginInvoke(new Action(ExitApp)); };

            _timer = new DispatcherTimer();
            _timer.Interval = TimeSpan.FromSeconds(1);
            _timer.Tick += Timer_Tick;

            Loaded += OnLoaded;
            Closing += OnClosing;
            Closed += OnClosed;
            Application.Current.SessionEnding += delegate
            {
                _exiting = true;
                try { _backend.Stop(); } catch { }
            };
        }

        private void ApplyWindowChrome()
        {
            try
            {
                WindowChrome chrome = new WindowChrome();
                chrome.CaptionHeight = 0;
                chrome.ResizeBorderThickness = new Thickness(6);
                chrome.GlassFrameThickness = new Thickness(0);
                chrome.UseAeroCaptionButtons = false;
                WindowChrome.SetWindowChrome(this, chrome);
            }
            catch (Exception ex)
            {
                Logger.Warn("WindowChrome 不可用，使用无边框窗口：" + ex.Message);
            }
        }

        private void BuildUi()
        {
            Grid root = new Grid();
            root.Background = Ui.BgGradient;

            Rectangle glow = new Rectangle();
            glow.Fill = Ui.MakeGlow();
            glow.IsHitTestVisible = false;
            glow.HorizontalAlignment = HorizontalAlignment.Left;
            glow.VerticalAlignment = VerticalAlignment.Top;
            glow.Width = 980;
            glow.Height = 620;
            glow.Margin = new Thickness(-260, -300, 0, 0);

            Grid content = new Grid();
            content.RowDefinitions.Add(new RowDefinition { Height = new GridLength(52) });
            content.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });

            UIElement title = BuildTitleBar();
            Grid.SetRow(title, 0);
            content.Children.Add(title);

            Grid body = new Grid();
            body.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(236) });
            body.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

            UIElement side = BuildSidebar();
            Grid.SetColumn(side, 0);
            body.Children.Add(side);

            UIElement main = BuildMain();
            Grid.SetColumn(main, 1);
            body.Children.Add(main);

            Grid.SetRow(body, 1);
            content.Children.Add(body);

            _toast = new Border();
            _toast.CornerRadius = new CornerRadius(8);
            _toast.Padding = new Thickness(16, 10, 16, 10);
            _toast.Margin = new Thickness(0, 62, 0, 0);
            _toast.HorizontalAlignment = HorizontalAlignment.Center;
            _toast.VerticalAlignment = VerticalAlignment.Top;
            _toast.BorderThickness = new Thickness(1);
            _toast.Visibility = Visibility.Collapsed;
            _toast.IsHitTestVisible = false;
            _toast.MaxWidth = 720;
            Panel.SetZIndex(_toast, 100);
            _toastText = Ui.Label("", 12.5, Ui.Text, FontWeights.Medium);
            _toastText.TextWrapping = TextWrapping.Wrap;
            _toast.Child = _toastText;
            Grid.SetRowSpan(_toast, 2);
            content.Children.Add(_toast);

            root.Children.Add(glow);
            root.Children.Add(content);

            Border frame = new Border();
            frame.BorderBrush = Ui.B("#1E2A3C");
            frame.BorderThickness = new Thickness(1);
            frame.Child = root;
            Content = frame;
        }

        private UIElement BuildTitleBar()
        {
            Grid bar = new Grid();
            bar.Height = 52;
            bar.Margin = new Thickness(16, 0, 8, 0);
            bar.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            bar.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            bar.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            bar.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            bar.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            bar.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            Image icon = new Image();
            icon.Source = Ui.LoadBitmap("OpenStarCloud.Resources.brand.png");
            icon.Width = 26;
            icon.Height = 26;
            icon.Stretch = Stretch.Uniform;
            Grid.SetColumn(icon, 0);
            bar.Children.Add(icon);

            StackPanel titles = new StackPanel();
            titles.Orientation = Orientation.Horizontal;
            titles.Margin = new Thickness(10, 0, 0, 0);
            titles.VerticalAlignment = VerticalAlignment.Center;
            TextBlock name = Ui.Label("OpenStarCloud", 15, Ui.Text, FontWeights.SemiBold);
            TextBlock edition = Ui.Label("桌面版", 11, Ui.Muted, FontWeights.Normal);
            edition.Margin = new Thickness(8, 2, 0, 0);
            titles.Children.Add(name);
            titles.Children.Add(edition);
            Grid.SetColumn(titles, 1);
            bar.Children.Add(titles);

            _titlePill = new Border();
            _titlePill.CornerRadius = new CornerRadius(10);
            _titlePill.Padding = new Thickness(9, 3, 9, 3);
            _titlePill.Background = Ui.WithAlpha(Ui.Dim, 0x22);
            _titlePill.BorderBrush = Ui.WithAlpha(Ui.Dim, 0x55);
            _titlePill.BorderThickness = new Thickness(1);
            _titlePill.VerticalAlignment = VerticalAlignment.Center;
            _titlePill.Margin = new Thickness(0, 0, 8, 0);
            _lblTitleState = Ui.Label("已停止", 11, Ui.Dim, FontWeights.SemiBold);
            _titlePill.Child = _lblTitleState;
            Grid.SetColumn(_titlePill, 3);
            bar.Children.Add(_titlePill);

            Button min = Ui.IconButton("−", false);
            min.ToolTip = "最小化";
            min.Click += delegate { WindowState = WindowState.Minimized; };
            Grid.SetColumn(min, 4);
            bar.Children.Add(min);

            Button close = Ui.IconButton("×", true);
            close.ToolTip = "关闭到托盘";
            close.Click += delegate { HideToTray(true); };
            Grid.SetColumn(close, 5);
            bar.Children.Add(close);

            bar.MouseLeftButtonDown += delegate(object sender, MouseButtonEventArgs e)
            {
                if (e.ChangedButton != MouseButton.Left) return;
                try { DragMove(); } catch { }
            };

            Border wrap = new Border();
            wrap.BorderBrush = Ui.CardBorder;
            wrap.BorderThickness = new Thickness(0, 0, 0, 1);
            wrap.Child = bar;
            return wrap;
        }

        private UIElement BuildSidebar()
        {
            Border side = new Border();
            side.Width = 236;
            side.Background = Ui.SideBg;
            side.BorderBrush = Ui.CardBorder;
            side.BorderThickness = new Thickness(0, 0, 1, 0);

            Grid grid = new Grid();
            grid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            grid.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
            grid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });

            StackPanel top = new StackPanel();
            top.Margin = new Thickness(20, 22, 16, 0);

            Grid brand = new Grid();
            brand.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            brand.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            Image logo = new Image();
            logo.Source = Ui.LoadBitmap("OpenStarCloud.Resources.brand.png");
            logo.Width = 46;
            logo.Height = 46;
            logo.Stretch = Stretch.Uniform;
            Grid.SetColumn(logo, 0);
            brand.Children.Add(logo);

            StackPanel brandText = new StackPanel();
            brandText.Margin = new Thickness(12, 0, 0, 0);
            brandText.VerticalAlignment = VerticalAlignment.Center;
            brandText.Children.Add(Ui.Label("OpenStarCloud", 18, Ui.Text, FontWeights.Bold));
            TextBlock ver = Ui.Label("桌面版 " + AppInfo.VersionText, 11, Ui.Muted, FontWeights.Normal);
            ver.Margin = new Thickness(0, 3, 0, 0);
            brandText.Children.Add(ver);
            Grid.SetColumn(brandText, 1);
            brand.Children.Add(brandText);
            top.Children.Add(brand);

            Border status = new Border();
            status.Background = Ui.PanelBg;
            status.BorderBrush = Ui.CardBorder;
            status.BorderThickness = new Thickness(1);
            status.CornerRadius = new CornerRadius(10);
            status.Padding = new Thickness(12, 10, 12, 10);
            status.Margin = new Thickness(0, 20, 0, 0);

            Grid statusGrid = new Grid();
            statusGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            statusGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            statusGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            _sideDot = new Ellipse();
            _sideDot.Width = 8;
            _sideDot.Height = 8;
            _sideDot.Fill = Ui.Dim;
            _sideDot.VerticalAlignment = VerticalAlignment.Center;
            _sideDot.Margin = new Thickness(0, 0, 8, 0);
            Grid.SetColumn(_sideDot, 0);
            statusGrid.Children.Add(_sideDot);

            _lblSideState = Ui.Label("已停止", 12, Ui.Text, FontWeights.SemiBold);
            _lblSideState.VerticalAlignment = VerticalAlignment.Center;
            Grid.SetColumn(_lblSideState, 1);
            statusGrid.Children.Add(_lblSideState);

            _lblSidePort = Ui.Label("端口 —", 11, Ui.Muted, FontWeights.Normal);
            _lblSidePort.VerticalAlignment = VerticalAlignment.Center;
            Grid.SetColumn(_lblSidePort, 2);
            statusGrid.Children.Add(_lblSidePort);

            status.Child = statusGrid;
            top.Children.Add(status);

            _btnNavHome = Ui.NavButton("文件浏览");
            _btnNavHome.Margin = new Thickness(0, 20, 0, 0);
            _btnNavHome.Click += delegate { ShowPage(0); };
            top.Children.Add(_btnNavHome);

            _btnNavMounts = Ui.NavButton("挂载管理");
            _btnNavMounts.Click += delegate { ShowPage(1); };
            top.Children.Add(_btnNavMounts);

            _btnNavSettings = Ui.NavButton("设置");
            _btnNavSettings.Click += delegate { ShowPage(2); };
            top.Children.Add(_btnNavSettings);

            Grid.SetRow(top, 0);
            grid.Children.Add(top);

            StackPanel bottom = new StackPanel();
            bottom.Margin = new Thickness(20, 0, 16, 18);
            Button openData = Ui.LinkButton("打开数据目录");
            openData.Margin = new Thickness(0, 2, 0, 2);
            openData.Click += delegate { AppPaths.OpenInExplorer(AppPaths.DataDir); };
            bottom.Children.Add(openData);
            Button openLogs = Ui.LinkButton("查看运行日志");
            openLogs.Click += delegate { AppPaths.OpenInExplorer(AppPaths.LogsDir); };
            bottom.Children.Add(openLogs);
            TextBlock hint = Ui.Label("关闭窗口不退出，双击托盘图标恢复", 10.5, Ui.Dim, FontWeights.Normal);
            hint.TextWrapping = TextWrapping.Wrap;
            hint.Margin = new Thickness(0, 10, 0, 0);
            bottom.Children.Add(hint);
            Grid.SetRow(bottom, 2);
            grid.Children.Add(bottom);

            side.Child = grid;
            return side;
        }

        private UIElement BuildMain()
        {
            Grid main = new Grid();
            main.Margin = new Thickness(22, 18, 22, 18);

            _pageHome = BuildHomePage();
            _pageMounts = BuildMountsPage();
            _pageMounts.Visibility = Visibility.Collapsed;
            _pageSettings = BuildSettingsPage();
            _pageSettings.Visibility = Visibility.Collapsed;

            main.Children.Add(_pageHome);
            main.Children.Add(_pageMounts);
            main.Children.Add(_pageSettings);
            return main;
        }

        private Grid BuildHomePage()
        {
            Grid page = new Grid();
            page.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            page.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            page.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            page.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });

            Border statusCard = Ui.Card(BuildStatusPanel());
            Grid.SetRow(statusCard, 0);
            page.Children.Add(statusCard);

            Border accountCard = BuildAccountCard();
            accountCard.Margin = new Thickness(0, 14, 0, 0);
            Grid.SetRow(accountCard, 1);
            page.Children.Add(accountCard);

            Grid actions = BuildActionRow();
            Grid.SetRow(actions, 2);
            page.Children.Add(actions);

            Border storageCard = BuildStorageCard();
            storageCard.Margin = new Thickness(0, 14, 0, 0);
            Grid.SetRow(storageCard, 3);
            page.Children.Add(storageCard);

            return page;
        }

        private Border BuildAccountCard()
        {
            StackPanel card = new StackPanel();
            card.Margin = new Thickness(20, 14, 20, 14);
            card.Children.Add(Ui.Label("默认账号", 14, Ui.Text, FontWeights.SemiBold));

            StackPanel row = new StackPanel();
            row.Orientation = Orientation.Horizontal;
            row.Margin = new Thickness(0, 8, 0, 0);
            row.VerticalAlignment = VerticalAlignment.Center;

            row.Children.Add(Ui.Label("用户名", 11.5, Ui.Muted, FontWeights.Normal));
            TextBlock user = Ui.Label(AppInfo.AdminUser, 12.5, Ui.Text, FontWeights.SemiBold);
            user.Margin = new Thickness(8, 0, 0, 0);
            user.VerticalAlignment = VerticalAlignment.Center;
            row.Children.Add(user);
            Button copyUser = Ui.SmallButton("复制", false);
            copyUser.Width = 64;
            copyUser.Margin = new Thickness(6, 0, 0, 0);
            copyUser.Click += delegate { CopyText(AppInfo.AdminUser); };
            row.Children.Add(copyUser);

            TextBlock sep = Ui.Label("·", 12, Ui.Dim, FontWeights.Normal);
            sep.Margin = new Thickness(16, 0, 16, 0);
            row.Children.Add(sep);

            row.Children.Add(Ui.Label("密码", 11.5, Ui.Muted, FontWeights.Normal));
            _lblAccountPassword = Ui.Label("••••••", 12.5, Ui.Text, FontWeights.SemiBold);
            _lblAccountPassword.Margin = new Thickness(8, 0, 0, 0);
            _lblAccountPassword.VerticalAlignment = VerticalAlignment.Center;
            row.Children.Add(_lblAccountPassword);
            _btnShowPassword = Ui.SmallButton("显示", false);
            _btnShowPassword.Width = 64;
            _btnShowPassword.Margin = new Thickness(6, 0, 0, 0);
            _btnShowPassword.Click += delegate
            {
                _showPassword = !_showPassword;
                _lblAccountPassword.Text = _showPassword ? AppInfo.AdminPassword : "••••••";
                _btnShowPassword.Content = _showPassword ? "隐藏" : "显示";
            };
            row.Children.Add(_btnShowPassword);
            Button copyPassword = Ui.SmallButton("复制", false);
            copyPassword.Width = 64;
            copyPassword.Margin = new Thickness(6, 0, 0, 0);
            copyPassword.Click += delegate { CopyText(AppInfo.AdminPassword); };
            row.Children.Add(copyPassword);

            card.Children.Add(row);
            TextBlock hint = Ui.Wrap("默认账号仅用于首次登录，可在管理后台修改；若已修改请以实际密码为准。", 10.5, Ui.Dim);
            hint.Margin = new Thickness(0, 6, 0, 0);
            card.Children.Add(hint);
            return Ui.Card(card);
        }

        private Border BuildStorageCard()
        {
            StackPanel card = new StackPanel();
            card.Margin = new Thickness(20, 16, 20, 16);
            card.Children.Add(Ui.Label("存储状态", 14, Ui.Text, FontWeights.SemiBold));

            _lblStorageSummary = Ui.Label("正在检查挂载…", 18, Ui.Text, FontWeights.Bold);
            _lblStorageSummary.Margin = new Thickness(0, 10, 0, 4);
            card.Children.Add(_lblStorageSummary);

            _lblStorageDetail = Ui.Wrap("正在读取已配置的存储。", 11.5, Ui.Muted);
            card.Children.Add(_lblStorageDetail);

            StackPanel buttons = new StackPanel();
            buttons.Orientation = Orientation.Horizontal;
            buttons.Margin = new Thickness(0, 12, 0, 0);
            _btnStorageAdd = Ui.PrimaryButton("添加存储");
            _btnStorageAdd.Width = 130;
            _btnStorageAdd.Click += delegate { OpenAddStorageDialog(); };
            buttons.Children.Add(_btnStorageAdd);
            _btnStorageManage = Ui.SecondaryButton("挂载管理");
            _btnStorageManage.Width = 100;
            _btnStorageManage.Margin = new Thickness(8, 0, 0, 0);
            _btnStorageManage.Click += delegate { ShowPage(1); };
            buttons.Children.Add(_btnStorageManage);
            Button refresh = Ui.LinkButton("刷新");
            refresh.Margin = new Thickness(12, 0, 0, 0);
            refresh.VerticalAlignment = VerticalAlignment.Center;
            refresh.Click += delegate { RefreshStorages(); };
            buttons.Children.Add(refresh);
            card.Children.Add(buttons);

            TextBlock tip = Ui.Wrap("文件浏览已移至系统浏览器：点击“在浏览器打开”或“用局域网地址打开”。", 11, Ui.Dim);
            tip.Margin = new Thickness(0, 10, 0, 0);
            card.Children.Add(tip);

            StackPanel guide = new StackPanel();
            guide.Margin = new Thickness(0, 16, 0, 0);
            guide.Children.Add(Ui.Label("使用步骤", 11, Ui.Muted, FontWeights.SemiBold));
            TextBlock g1 = Ui.Wrap("1. 添加或启用一个存储；2. 点“在浏览器打开”；3. 在浏览器中浏览 / 上传 / 登录管理。", 11, Ui.Dim);
            g1.Margin = new Thickness(0, 4, 0, 0);
            guide.Children.Add(g1);
            TextBlock g2 = Ui.Wrap("局域网设备请用上方“局域网”地址；安装时勾选“允许局域网访问”可通过 Windows 防火墙。", 11, Ui.Dim);
            g2.Margin = new Thickness(0, 3, 0, 0);
            guide.Children.Add(g2);
            card.Children.Add(guide);

            Border border = Ui.Card(card);
            border.VerticalAlignment = VerticalAlignment.Stretch;
            return border;
        }

        private void UpdateStorageSummary()
        {
            if (_lblStorageSummary == null) return;
            if (!_storagesLoaded)
            {
                _lblStorageSummary.Text = string.IsNullOrEmpty(_storageError) ? "正在检查挂载…" : "挂载读取失败";
                _lblStorageSummary.Foreground = Ui.Text;
                _lblStorageDetail.Text = string.IsNullOrEmpty(_storageError) ? "正在读取已配置的存储。" : _storageError;
                if (_lblStorageState != null) _lblStorageState.Text = "存储：读取中";
                return;
            }
            if (_storageCount == 0)
            {
                _lblStorageSummary.Text = "还没有挂载任何存储";
                _lblStorageSummary.Foreground = Ui.Amber;
                _lblStorageDetail.Text = "点“添加存储”挂载本地目录或网盘；添加后在浏览器中浏览文件。";
                if (_lblStorageState != null) _lblStorageState.Text = "存储：无";
                return;
            }
            if (!_hasEnabledStorage)
            {
                _lblStorageSummary.Text = "所有存储都已禁用";
                _lblStorageSummary.Foreground = Ui.Amber;
                _lblStorageDetail.Text = "在“挂载管理”中启用一个存储；文件浏览请使用系统浏览器。";
                if (_lblStorageState != null) _lblStorageState.Text = "存储：全部禁用";
                return;
            }
            _lblStorageSummary.Text = "已启用 " + _storageCount + " 个存储";
            _lblStorageSummary.Foreground = Ui.Green;
            _lblStorageDetail.Text = "文件浏览请点击“在浏览器打开”或“用局域网地址打开”。";
            if (_lblStorageState != null) _lblStorageState.Text = "存储：" + _storageCount + " 个已启用";
        }

        private UIElement BuildStatusPanel()
        {
            StackPanel panel = new StackPanel();
            panel.Children.Add(BuildStatusGrid());
            panel.Children.Add(BuildLanBar());
            return panel;
        }

        private Border BuildLanBar()
        {
            Border bar = new Border();
            bar.BorderBrush = Ui.CardBorder;
            bar.BorderThickness = new Thickness(0, 1, 0, 0);
            bar.Padding = new Thickness(18, 10, 18, 10);

            StackPanel root = new StackPanel();
            StackPanel row = new StackPanel();
            row.Orientation = Orientation.Horizontal;
            row.VerticalAlignment = VerticalAlignment.Center;

            TextBlock localLabel = Ui.Label("本机", 11, Ui.Muted, FontWeights.Normal);
            localLabel.VerticalAlignment = VerticalAlignment.Center;
            row.Children.Add(localLabel);
            _lblLocalUrl = Ui.Label("—", 11.5, Ui.Accent, FontWeights.SemiBold);
            _lblLocalUrl.VerticalAlignment = VerticalAlignment.Center;
            _lblLocalUrl.Margin = new Thickness(6, 0, 0, 0);
            row.Children.Add(_lblLocalUrl);
            _btnCopyLocal = Ui.SmallButton("复制", false);
            _btnCopyLocal.Width = 64;
            _btnCopyLocal.Margin = new Thickness(6, 0, 0, 0);
            _btnCopyLocal.Click += delegate { CopyText(_lblLocalUrl.Text); };
            row.Children.Add(_btnCopyLocal);

            TextBlock sep = Ui.Label("·", 12, Ui.Dim, FontWeights.Normal);
            sep.Margin = new Thickness(14, 0, 14, 0);
            row.Children.Add(sep);

            TextBlock lanLabel = Ui.Label("局域网", 11, Ui.Muted, FontWeights.Normal);
            lanLabel.VerticalAlignment = VerticalAlignment.Center;
            row.Children.Add(lanLabel);
            _lblLanUrl = Ui.Label("未检测到局域网 IPv4", 11.5, Ui.Accent, FontWeights.SemiBold);
            _lblLanUrl.VerticalAlignment = VerticalAlignment.Center;
            _lblLanUrl.Margin = new Thickness(6, 0, 0, 0);
            row.Children.Add(_lblLanUrl);
            _btnCopyLan = Ui.SmallButton("复制", false);
            _btnCopyLan.Width = 64;
            _btnCopyLan.Margin = new Thickness(6, 0, 0, 0);
            _btnCopyLan.Click += delegate { CopyText(_lblLanUrl.Text); };
            row.Children.Add(_btnCopyLan);

            _lanPill = new Border();
            _lanPill.CornerRadius = new CornerRadius(9);
            _lanPill.Padding = new Thickness(8, 3, 8, 3);
            _lanPill.Margin = new Thickness(14, 0, 0, 0);
            _lanPill.Background = Ui.WithAlpha(Ui.Muted, 0x22);
            _lanPill.BorderBrush = Ui.WithAlpha(Ui.Muted, 0x55);
            _lanPill.BorderThickness = new Thickness(1);
            _lanPillText = Ui.Label("检测中…", 10.5, Ui.Muted, FontWeights.SemiBold);
            _lanPill.Child = _lanPillText;
            row.Children.Add(_lanPill);

            _lblStorageState = Ui.Label("存储：读取中", 10.5, Ui.Muted, FontWeights.Normal);
            _lblStorageState.Margin = new Thickness(12, 0, 0, 0);
            _lblStorageState.VerticalAlignment = VerticalAlignment.Center;
            row.Children.Add(_lblStorageState);
            root.Children.Add(row);

            _lblLanHint = Ui.Wrap("启动服务后检测局域网访问。", 10.5, Ui.Dim);
            _lblLanHint.Margin = new Thickness(0, 5, 0, 0);
            root.Children.Add(_lblLanHint);

            bar.Child = root;
            return bar;
        }

        private void CopyText(string text)
        {
            try
            {
                if (!string.IsNullOrEmpty(text))
                {
                    Clipboard.SetText(text);
                    ShowToast("已复制。", false);
                }
            }
            catch (Exception ex)
            {
                Logger.Warn("复制失败：" + ex.Message);
            }
        }

        private void UpdateLanDisplay()
        {
            if (_lblLocalUrl == null) return;
            int port = _backend.Port > 0 ? _backend.Port : ConfigBuilder.ReadConfiguredPort();
            _lblLocalUrl.Text = "http://127.0.0.1:" + port;
            string ip = string.IsNullOrEmpty(_lanIp) ? LanHelper.Primary() : _lanIp;
            _lanIp = ip;
            if (string.IsNullOrEmpty(ip))
            {
                _lblLanUrl.Text = "未检测到局域网 IPv4";
                _lblLanUrl.Foreground = Ui.Muted;
                _btnCopyLan.IsEnabled = false;
            }
            else
            {
                _lblLanUrl.Text = "http://" + ip + ":" + port;
                _lblLanUrl.Foreground = Ui.Accent;
                _btnCopyLan.IsEnabled = true;
            }
        }

        private void SetLanPill(string text, SolidColorBrush color)
        {
            if (_lanPill == null) return;
            _lanPillText.Text = text;
            _lanPillText.Foreground = color;
            _lanPill.Background = Ui.WithAlpha(color, 0x22);
            _lanPill.BorderBrush = Ui.WithAlpha(color, 0x55);
        }

        private void ProbeLan()
        {
            if (_lanProbeRunning) return;
            if (_backend.State != BackendState.Running || _backend.Port <= 0)
            {
                SetLanPill("仅本机", Ui.Muted);
                if (_lblLanHint != null) _lblLanHint.Text = "启动服务后检测局域网访问。";
                return;
            }
            _lanProbeRunning = true;
            int port = _backend.Port;
            string ip = LanHelper.Primary();
            _lanIp = ip;
            int physical = LanHelper.CountPhysical();
            SetLanPill("检测中…", Ui.Muted);
            if (_lblLanHint != null) _lblLanHint.Text = "正在分别请求 127.0.0.1 与局域网 IP…";
            string localUrl = "http://127.0.0.1:" + port + "/api/public/settings";
            string lanUrl = string.IsNullOrEmpty(ip) ? "" : "http://" + ip + ":" + port + "/api/public/settings";
            ThreadPool.QueueUserWorkItem(delegate
            {
                string localError = "";
                string lanError = "";
                string localBody = Http.GetRaw(localUrl, 5000, out localError);
                string lanBody = string.IsNullOrEmpty(lanUrl) ? null : Http.GetRaw(lanUrl, 5000, out lanError);
                bool firewall = LanHelper.HasFirewallRule();
                Dispatcher.BeginInvoke(new Action(delegate
                {
                    _lanProbeRunning = false;
                    UpdateLanDisplay();
                    ApplyLanProbe(!string.IsNullOrEmpty(localBody), !string.IsNullOrEmpty(lanBody),
                        firewall, ip, physical, localError, lanError);
                }));
            });
        }

        private void ApplyLanProbe(bool localOk, bool lanOk, bool firewall, string ip, int physical,
            string localError, string lanError)
        {
            if (!localOk)
            {
                SetLanPill("本机访问失败", Ui.Red);
                _lblLanHint.Text = "本机 http://127.0.0.1:" + _backend.Port + " 请求失败："
                    + (string.IsNullOrEmpty(localError) ? "无响应" : localError)
                    + "。请检查后端是否绑定成功、端口是否被占用。";
                return;
            }
            if (string.IsNullOrEmpty(ip))
            {
                SetLanPill("仅本机", Ui.Amber);
                _lblLanHint.Text = "未检测到非回环 IPv4，当前只能通过 127.0.0.1 访问。";
                return;
            }
            if (!lanOk)
            {
                SetLanPill("仅本机 / 局域网异常", Ui.Red);
                if (!firewall)
                {
                    _lblLanHint.Text = "局域网 http://" + ip + ":" + _backend.Port
                        + " 请求失败；未检测到防火墙规则 OpenStarCloud，可能被 Windows 防火墙拦截。"
                        + " 请在安装时勾选“允许局域网访问”，或手动放行 backend\\openlist.exe。";
                }
                else
                {
                    _lblLanHint.Text = "局域网 http://" + ip + ":" + _backend.Port
                        + " 请求失败：" + (string.IsNullOrEmpty(lanError) ? "无响应" : lanError)
                        + "。请检查后端是否监听 0.0.0.0、端口是否被占用或多网卡地址是否正确。";
                }
                if (physical > 1) _lblLanHint.Text += "（检测到 " + physical + " 个物理网卡，当前显示第一个 IP）";
                return;
            }
            if (!firewall)
            {
                SetLanPill("局域网可访问（防火墙未确认）", Ui.Amber);
                _lblLanHint.Text = "本机访问 http://" + ip + ":" + _backend.Port
                    + " 成功，但未检测到防火墙规则 OpenStarCloud；外部设备仍可能被拦截。"
                    + " 请在安装时勾选“允许局域网访问”，或手动放行 backend\\openlist.exe。";
                return;
            }
            SetLanPill("局域网可访问", Ui.Green);
            _lblLanHint.Text = "http://" + ip + ":" + _backend.Port
                + " 可访问；防火墙规则 OpenStarCloud 已存在。"
                + (physical > 1 ? " 检测到 " + physical + " 个物理网卡，当前显示第一个 IP。" : "");
        }

        private UIElement BuildStatusGrid()
        {
            Grid g = new Grid();
            g.Margin = new Thickness(2);
            for (int i = 0; i < 7; i++)
            {
                bool stat = (i % 2 == 0);
                g.ColumnDefinitions.Add(new ColumnDefinition
                {
                    Width = stat ? new GridLength(1, GridUnitType.Star) : new GridLength(1)
                });
            }

            StackPanel stateValue = new StackPanel();
            stateValue.Orientation = Orientation.Horizontal;
            _dot = new Ellipse();
            _dot.Width = 10;
            _dot.Height = 10;
            _dot.Fill = Ui.Dim;
            _dot.VerticalAlignment = VerticalAlignment.Center;
            _dot.Margin = new Thickness(0, 0, 8, 0);
            stateValue.Children.Add(_dot);
            _lblStateText = Ui.Label("已停止", 18, Ui.Text, FontWeights.Bold);
            stateValue.Children.Add(_lblStateText);
            _updateDot = new Ellipse();
            _updateDot.Width = 8;
            _updateDot.Height = 8;
            _updateDot.Fill = Ui.Red;
            _updateDot.Margin = new Thickness(8, 0, 0, 0);
            _updateDot.VerticalAlignment = VerticalAlignment.Center;
            _updateDot.Visibility = Visibility.Collapsed;
            _updateDot.ToolTip = "发现新版本";
            stateValue.Children.Add(_updateDot);
            AddStatCell(g, 0, "服务状态", stateValue);

            _lblAddress = Ui.Label("—", 15, Ui.Accent, FontWeights.SemiBold);
            _lblAddress.Cursor = Cursors.Hand;
            _lblAddress.ToolTip = "在系统默认浏览器中打开";
            _lblAddress.MouseLeftButtonUp += delegate { OpenExternal(); };
            AddStatCell(g, 2, "访问地址", _lblAddress);

            _lblVersion = Ui.Label("—", 15, Ui.Text, FontWeights.SemiBold);
            _lblVersion.TextTrimming = TextTrimming.CharacterEllipsis;
            AddStatCell(g, 4, "OpenList 版本", _lblVersion);

            _lblMemory = Ui.Label("—", 15, Ui.Text, FontWeights.SemiBold);
            AddStatCell(g, 6, "内存占用", _lblMemory);

            for (int i = 1; i <= 5; i += 2)
            {
                Border sep = Ui.Separator();
                Grid.SetColumn(sep, i);
                g.Children.Add(sep);
            }

            return g;
        }

        private void AddStatCell(Grid g, int column, string label, FrameworkElement value)
        {
            StackPanel sp = new StackPanel();
            sp.Margin = new Thickness(20, 16, 20, 16);
            sp.Children.Add(Ui.Label(label, 11, Ui.Muted, FontWeights.Normal));
            value.Margin = new Thickness(0, 6, 0, 0);
            sp.Children.Add(value);
            Grid.SetColumn(sp, column);
            g.Children.Add(sp);
        }

        private Grid BuildActionRow()
        {
            Grid row = new Grid();
            row.Margin = new Thickness(0, 14, 0, 0);
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            StackPanel buttons = new StackPanel();
            buttons.Orientation = Orientation.Horizontal;

            _btnStart = Ui.PrimaryButton("启动服务");
            _btnStart.Width = 140;
            _btnStart.Click += delegate { _backend.Start(); UpdateUi(); };
            buttons.Children.Add(_btnStart);

            _btnStop = Ui.SecondaryButton("停止");
            _btnStop.Width = 80;
            _btnStop.Margin = new Thickness(10, 0, 0, 0);
            _btnStop.Click += delegate { _backend.Stop(); UpdateUi(); };
            buttons.Children.Add(_btnStop);

            _btnRestart = Ui.SecondaryButton("重启");
            _btnRestart.Width = 90;
            _btnRestart.Margin = new Thickness(10, 0, 0, 0);
            _btnRestart.Click += delegate
            {
                _btnRestart.IsEnabled = false;
                ThreadPool.QueueUserWorkItem(delegate { _backend.Restart(); });
            };
            buttons.Children.Add(_btnRestart);

            _btnOpen = Ui.OutlineButton("在浏览器打开");
            _btnOpen.Width = 155;
            _btnOpen.Margin = new Thickness(10, 0, 0, 0);
            _btnOpen.Click += delegate { OpenExternal(); };
            buttons.Children.Add(_btnOpen);

            _btnOpenLan = Ui.OutlineButton("用局域网地址打开");
            _btnOpenLan.Width = 185;
            _btnOpenLan.Margin = new Thickness(8, 0, 0, 0);
            _btnOpenLan.Click += delegate { OpenLanExternal(); };
            buttons.Children.Add(_btnOpenLan);

            Grid.SetColumn(buttons, 0);
            row.Children.Add(buttons);

            TextBlock hint = Ui.Label("关闭窗口后服务继续在托盘运行", 11, Ui.Dim, FontWeights.Normal);
            hint.VerticalAlignment = VerticalAlignment.Center;
            hint.HorizontalAlignment = HorizontalAlignment.Right;
            Grid.SetColumn(hint, 2);
            row.Children.Add(hint);

            return row;
        }

        private UIElement BuildWebCard()
        {
            Grid g = new Grid();
            g.RowDefinitions.Add(new RowDefinition { Height = new GridLength(46) });
            g.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });

            Border toolbar = new Border();
            toolbar.BorderBrush = Ui.CardBorder;
            toolbar.BorderThickness = new Thickness(0, 0, 0, 1);
            toolbar.Padding = new Thickness(16, 0, 12, 0);

            Grid tg = new Grid();
            tg.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            tg.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            tg.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            tg.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            tg.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            tg.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            TextBlock title = Ui.Label("文件浏览", 14, Ui.Text, FontWeights.SemiBold);
            title.VerticalAlignment = VerticalAlignment.Center;
            Grid.SetColumn(title, 0);
            tg.Children.Add(title);

            _lblWebStatus = Ui.Label("等待服务启动", 11, Ui.Muted, FontWeights.Normal);
            _lblWebStatus.VerticalAlignment = VerticalAlignment.Center;
            _lblWebStatus.Margin = new Thickness(12, 0, 0, 0);
            Grid.SetColumn(_lblWebStatus, 1);
            tg.Children.Add(_lblWebStatus);

            StackPanel tools = new StackPanel();
            tools.Orientation = Orientation.Horizontal;
            tools.VerticalAlignment = VerticalAlignment.Center;

            Button refresh = Ui.LinkButton("刷新");
            refresh.Margin = new Thickness(0, 0, 16, 0);
            refresh.Click += delegate
            {
                if (_backend.State == BackendState.Running)
                {
                    try { _browser.Refresh(); } catch { }
                }
            };
            tools.Children.Add(refresh);

            Button standard = Ui.LinkButton("标准模式");
            standard.ToolTip = "使用系统默认浏览器打开新版界面";
            standard.Click += delegate { OpenExternal(); };
            tools.Children.Add(standard);
            Grid.SetColumn(tools, 4);
            tg.Children.Add(tools);

            Border mode = Ui.Pill("兼容模式", Ui.Accent);
            mode.VerticalAlignment = VerticalAlignment.Center;
            mode.Margin = new Thickness(16, 0, 2, 0);
            Grid.SetColumn(mode, 5);
            tg.Children.Add(mode);

            toolbar.Child = tg;
            Grid.SetRow(toolbar, 0);
            g.Children.Add(toolbar);

            Grid host = new Grid();
            host.Background = Ui.B("#0A0F17");
            host.ClipToBounds = true;

            _browser = new WebBrowser();
            _browser.Visibility = Visibility.Collapsed;
            _browser.Navigating += Browser_Navigating;
            _browser.LoadCompleted += Browser_LoadCompleted;
            _browser.Navigated += Browser_Navigated;
            host.Children.Add(_browser);

            _webOverlay = new Border();
            _webOverlay.Background = Ui.B("#0B1018");
            StackPanel center = new StackPanel();
            center.HorizontalAlignment = HorizontalAlignment.Center;
            center.VerticalAlignment = VerticalAlignment.Center;
            center.MaxWidth = 460;

            Image logo = new Image();
            logo.Source = Ui.LoadBitmap("OpenStarCloud.Resources.brand.png");
            logo.Width = 54;
            logo.Height = 54;
            logo.Stretch = Stretch.Uniform;
            logo.HorizontalAlignment = HorizontalAlignment.Center;
            logo.Opacity = 0.9;
            center.Children.Add(logo);

            _overlayTitle = Ui.Label("服务未启动", 17, Ui.Text, FontWeights.SemiBold);
            _overlayTitle.HorizontalAlignment = HorizontalAlignment.Center;
            _overlayTitle.Margin = new Thickness(0, 14, 0, 0);
            center.Children.Add(_overlayTitle);

            _overlayText = Ui.Wrap("点击下方按钮启动 OpenList 后端，首次启动会自动初始化站点。", 12, Ui.Muted);
            _overlayText.TextAlignment = TextAlignment.Center;
            _overlayText.HorizontalAlignment = HorizontalAlignment.Center;
            _overlayText.Margin = new Thickness(0, 8, 0, 0);
            center.Children.Add(_overlayText);

            _btnOverlayStart = Ui.PrimaryButton("启动服务");
            _btnOverlayStart.Width = 132;
            _btnOverlayStart.Margin = new Thickness(0, 18, 0, 0);
            _btnOverlayStart.HorizontalAlignment = HorizontalAlignment.Center;
            _btnOverlayStart.Click += delegate { HandleOverlayAction(); };
            center.Children.Add(_btnOverlayStart);

            _webOverlay.Child = center;
            host.Children.Add(_webOverlay);

            Grid.SetRow(host, 1);
            g.Children.Add(host);
            return g;
        }

        private Grid BuildSettingsPage()
        {
            _langReady = false;
            _themeReady = false;
            Grid page = new Grid();
            page.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            page.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });

            StackPanel header = new StackPanel();
            header.Margin = new Thickness(2, 4, 0, 16);
            header.Children.Add(Ui.Label("设置", 24, Ui.Text, FontWeights.Bold));
            TextBlock sub = Ui.Label("启动项、端口、数据目录与更新检查", 12, Ui.Muted, FontWeights.Normal);
            sub.Margin = new Thickness(0, 6, 0, 0);
            header.Children.Add(sub);
            Grid.SetRow(header, 0);
            page.Children.Add(header);

            ScrollViewer scroll = new ScrollViewer();
            scroll.VerticalScrollBarVisibility = ScrollBarVisibility.Auto;
            scroll.HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled;
            _settingsScroll = scroll;

            StackPanel list = new StackPanel();
            list.Margin = new Thickness(0, 0, 10, 0);

            StackPanel languageCard = new StackPanel();
            languageCard.Margin = new Thickness(20, 18, 20, 14);
            languageCard.Children.Add(Ui.Label(Strings.IsEnglish ? "Language" : "语言 / Language", 16, Ui.Text, FontWeights.SemiBold));

            StackPanel langChoices = new StackPanel();
            langChoices.Orientation = Orientation.Horizontal;
            RadioButton langAuto = MakeLanguageRadio("跟随系统", Strings.Auto);
            RadioButton langZh = MakeLanguageRadio(Strings.IsEnglish ? "Simplified Chinese" : "简体中文", Strings.Chinese);
            RadioButton langEn = MakeLanguageRadio("English", Strings.English);
            langChoices.Children.Add(langAuto);
            langChoices.Children.Add(langZh);
            langChoices.Children.Add(langEn);
            if (Strings.Mode == Strings.Chinese) langZh.IsChecked = true;
            else if (Strings.Mode == Strings.English) langEn.IsChecked = true;
            else langAuto.IsChecked = true;
            _langReady = true;
            languageCard.Children.Add(SettingRow("界面语言",
                "切换语言后应用会自动重启。", langChoices));
            Border languageCardBorder = Ui.Card(languageCard);
            languageCardBorder.Margin = new Thickness(0, 0, 0, 14);
            list.Children.Add(languageCardBorder);

            StackPanel appearanceCard = new StackPanel();
            appearanceCard.Margin = new Thickness(20, 18, 20, 14);
            appearanceCard.Children.Add(Ui.Label(Strings.IsEnglish ? "Appearance" : "外观 / Appearance", 16, Ui.Text, FontWeights.SemiBold));
            StackPanel themeChoices = new StackPanel();
            themeChoices.Orientation = Orientation.Horizontal;
            RadioButton themeAuto = MakeThemeRadio("跟随系统", Theme.Auto);
            RadioButton themeLight = MakeThemeRadio("浅色", Theme.Light);
            RadioButton themeDark = MakeThemeRadio("深色", Theme.Dark);
            themeChoices.Children.Add(themeAuto);
            themeChoices.Children.Add(themeLight);
            themeChoices.Children.Add(themeDark);
            if (Theme.Mode == Theme.Light) themeLight.IsChecked = true;
            else if (Theme.Mode == Theme.Dark) themeDark.IsChecked = true;
            else themeAuto.IsChecked = true;
            _themeReady = true;
            appearanceCard.Children.Add(SettingRow("界面主题",
                "切换主题会立即刷新界面。", themeChoices));
            Border appearanceBorder = Ui.Card(appearanceCard);
            appearanceBorder.Margin = new Thickness(0, 0, 0, 14);
            list.Children.Add(appearanceBorder);

            StackPanel startup = new StackPanel();
            startup.Margin = new Thickness(20, 18, 20, 14);
            startup.Children.Add(Ui.Label("启动与端口", 16, Ui.Text, FontWeights.SemiBold));

            _btnAutoStart = Ui.SecondaryButton("已关闭");
            _btnAutoStart.Width = 92;
            _btnAutoStart.Click += delegate
            {
                AutoStart.Set(!AutoStart.IsEnabled);
                UpdateAutoStartUi();
            };
            startup.Children.Add(SettingRow("开机自启",
                "登录 Windows 后自动最小化到托盘并启动文件服务。", _btnAutoStart));

            _txtPort = Ui.Input(ConfigBuilder.ReadConfiguredPort().ToString());
            _txtPort.Width = 92;
            _btnPortSave = Ui.SecondaryButton("保存并重启");
            _btnPortSave.Width = 150;
            _btnPortSave.Margin = new Thickness(10, 0, 0, 0);
            _btnPortSave.Click += delegate { SavePort(); };
            StackPanel portBox = new StackPanel();
            portBox.Orientation = Orientation.Horizontal;
            portBox.Children.Add(_txtPort);
            portBox.Children.Add(_btnPortSave);
            startup.Children.Add(SettingRow("服务端口",
                "默认 9180；被占用时自动 +1。修改端口会重启后端。", portBox));

            _lblPortHint = Ui.Label("", 11, Ui.Muted, FontWeights.Normal);
            _lblPortHint.Margin = new Thickness(0, 2, 0, 6);
            startup.Children.Add(_lblPortHint);

            Border startupCard = Ui.Card(startup);
            startupCard.Margin = new Thickness(0, 0, 0, 14);
            list.Children.Add(startupCard);

            StackPanel dataCard = new StackPanel();
            dataCard.Margin = new Thickness(20, 18, 20, 14);
            dataCard.Children.Add(Ui.Label("数据与日志", 16, Ui.Text, FontWeights.SemiBold));

            Button openData = Ui.SecondaryButton("打开");
            openData.Width = 74;
            openData.Click += delegate { AppPaths.OpenInExplorer(AppPaths.DataDir); };
            dataCard.Children.Add(SettingRow("数据目录",
                AppPaths.DataDir, openData));

            StackPanel logBox = new StackPanel();
            logBox.Orientation = Orientation.Horizontal;
            Button openLogs = Ui.SecondaryButton("打开");
            openLogs.Width = 74;
            openLogs.Click += delegate { AppPaths.OpenInExplorer(AppPaths.LogsDir); };
            Button clearLogs = Ui.SecondaryButton("清空日志");
            clearLogs.Width = 112;
            clearLogs.Margin = new Thickness(8, 0, 0, 0);
            clearLogs.Click += delegate { ClearLogs(); };
            logBox.Children.Add(openLogs);
            logBox.Children.Add(clearLogs);
            dataCard.Children.Add(SettingRow("日志目录", AppPaths.LogsDir, logBox));

            StackPanel logTools = new StackPanel();
            logTools.Orientation = Orientation.Horizontal;
            logTools.Margin = new Thickness(0, 6, 0, 4);
            Button logRefresh = Ui.LinkButton("刷新");
            logRefresh.Click += delegate { LoadLogPreview(); };
            logTools.Children.Add(logRefresh);
            dataCard.Children.Add(logTools);
            dataCard.Children.Add(Ui.Label("日志预览", 12, Ui.Muted, FontWeights.Normal));
            _logPreview = new TextBox();
            _logPreview.IsReadOnly = true;
            _logPreview.AcceptsReturn = true;
            _logPreview.TextWrapping = TextWrapping.NoWrap;
            _logPreview.Height = 150;
            _logPreview.Margin = new Thickness(0, 4, 0, 4);
            _logPreview.FontFamily = new FontFamily("Consolas, Microsoft YaHei");
            _logPreview.FontSize = 10.5;
            _logPreview.Background = Ui.InputBg;
            _logPreview.Foreground = Ui.Text;
            _logPreview.BorderBrush = Ui.InputBorder;
            _logPreview.BorderThickness = new Thickness(1);
            _logPreview.VerticalScrollBarVisibility = ScrollBarVisibility.Auto;
            _logPreview.HorizontalScrollBarVisibility = ScrollBarVisibility.Auto;
            dataCard.Children.Add(_logPreview);
            LoadLogPreview();

            Border dataCardBorder = Ui.Card(dataCard);
            dataCardBorder.Margin = new Thickness(0, 0, 0, 14);
            list.Children.Add(dataCardBorder);

            StackPanel updateCard = new StackPanel();
            updateCard.Margin = new Thickness(20, 18, 20, 16);
            updateCard.Children.Add(Ui.Label("版本更新", 16, Ui.Text, FontWeights.SemiBold));

            StackPanel updateButtons = new StackPanel();
            updateButtons.Orientation = Orientation.Horizontal;
            _btnCheckUpdate = Ui.SecondaryButton("检查更新");
            _btnCheckUpdate.Width = 150;
            _btnCheckUpdate.Click += delegate { CheckUpdate(true); };
            updateButtons.Children.Add(_btnCheckUpdate);
            updateCard.Children.Add(SettingRow("检查更新",
                "Windows 清单 latest-win.json：HTTPS/HTTP API 优先，失败自动降级 Star 静态清单；按 versionCode 比较。", updateButtons));

            _lblUpdateStatus = Ui.Wrap(UpdateStatusText("尚未检查", null), 11.5, Ui.Muted);
            _lblUpdateStatus.Margin = new Thickness(0, 4, 0, 6);
            updateCard.Children.Add(_lblUpdateStatus);

            Border updateCardBorder = Ui.Card(updateCard);
            updateCardBorder.Margin = new Thickness(0, 0, 0, 14);
            list.Children.Add(updateCardBorder);

            StackPanel about = new StackPanel();
            about.Margin = new Thickness(20, 18, 20, 16);
            about.Children.Add(Ui.Label("关于", 16, Ui.Text, FontWeights.SemiBold));
            about.Children.Add(AboutRow("产品", "OpenStarCloud 桌面版 " + AppInfo.VersionText + " (" + AppInfo.VersionCode + ")"));
            _lblAboutBackend = Ui.Label("—", 12, Ui.Muted, FontWeights.Normal);
            about.Children.Add(AboutRowControl("OpenList 后端", _lblAboutBackend));
            about.Children.Add(AboutRow("前端 ES5", WebVersions.Es5));
            about.Children.Add(AboutRow("兼容前端 ES3", WebVersions.Es3));
            about.Children.Add(AboutRow("管理员账号", AppInfo.AdminUser + " / " + AppInfo.AdminPassword + "（首次启动，请登录后修改）"));
            string os = Environment.OSVersion.VersionString + " · " + (AppPaths.Is64BitOs ? "64 位" : "32 位");
            about.Children.Add(AboutRow("运行环境", os + " · " + IeHelper.Describe()));
            about.Children.Add(AboutRow("数据目录", AppPaths.DataDir));

            Border aboutCard = Ui.Card(about);
            list.Children.Add(aboutCard);

            TextBlock footer = Ui.Label("OpenStarCloud · 基于 OpenList 后端 · 本机 127.0.0.1 运行",
                10.5, Ui.Dim, FontWeights.Normal);
            footer.Margin = new Thickness(4, 6, 0, 10);
            list.Children.Add(footer);

            scroll.Content = list;
            Grid.SetRow(scroll, 1);
            page.Children.Add(scroll);

            return page;
        }

        private Grid BuildMountsPage()
        {
            Grid page = new Grid();
            page.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            page.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });

            Grid header = new Grid();
            header.Margin = new Thickness(2, 4, 0, 14);
            header.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            header.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            header.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            StackPanel titles = new StackPanel();
            titles.Children.Add(Ui.Label("挂载管理", 24, Ui.Text, FontWeights.Bold));
            _lblMountSummary = Ui.Label("正在读取挂载…", 11.5, Ui.Muted, FontWeights.Normal);
            _lblMountSummary.Margin = new Thickness(0, 6, 0, 0);
            titles.Children.Add(_lblMountSummary);
            Grid.SetColumn(titles, 0);
            header.Children.Add(titles);

            _btnRefreshStorages = Ui.SecondaryButton("刷新");
            _btnRefreshStorages.Width = 80;
            _btnRefreshStorages.Margin = new Thickness(0, 0, 8, 0);
            _btnRefreshStorages.Click += delegate { RefreshStorages(); };
            Grid.SetColumn(_btnRefreshStorages, 1);
            header.Children.Add(_btnRefreshStorages);

            _btnAddStorage = Ui.PrimaryButton("+ 添加存储");
            _btnAddStorage.Width = 136;
            _btnAddStorage.Click += delegate { OpenAddStorageDialog(); };
            Grid.SetColumn(_btnAddStorage, 2);
            header.Children.Add(_btnAddStorage);

            Grid.SetRow(header, 0);
            page.Children.Add(header);

            ScrollViewer scroll = new ScrollViewer();
            scroll.VerticalScrollBarVisibility = ScrollBarVisibility.Auto;
            scroll.HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled;
            _mountList = new StackPanel();
            _mountList.Margin = new Thickness(0, 0, 10, 0);
            scroll.Content = _mountList;
            Grid.SetRow(scroll, 1);
            page.Children.Add(scroll);
            return page;
        }

        private void RenderMounts()
        {
            if (_mountList == null) return;
            _mountList.Children.Clear();
            if (!_storagesLoaded)
            {
                _lblMountSummary.Text = string.IsNullOrEmpty(_storageError) ? "正在读取挂载…" : "挂载读取失败";
                _mountList.Children.Add(InfoCard(string.IsNullOrEmpty(_storageError)
                    ? "正在读取挂载列表…"
                    : "无法读取挂载列表：" + _storageError, true));
                Strings.Apply(_pageMounts);
                return;
            }
            _lblMountSummary.Text = _storageCount + " 个挂载 · " + (_hasEnabledStorage ? "有可用存储" : "全部禁用");
            if (_storageCount == 0)
            {
                _mountList.Children.Add(BuildEmptyMountsCard());
                Strings.Apply(_pageMounts);
                return;
            }
            for (int i = 0; i < StorageService.Storages.Count; i++)
            {
                _mountList.Children.Add(BuildStorageCard(StorageService.Storages[i]));
            }
            Strings.Apply(_pageMounts);
        }

        private Border InfoCard(string message, bool retry)
        {
            StackPanel panel = new StackPanel();
            panel.Margin = new Thickness(24);
            panel.Children.Add(Ui.Wrap(message, 12.5, Ui.Muted));
            if (retry)
            {
                Button button = Ui.SecondaryButton("重试");
                button.Width = 90;
                button.Margin = new Thickness(0, 12, 0, 0);
                button.HorizontalAlignment = HorizontalAlignment.Left;
                button.Click += delegate { RefreshStorages(); };
                panel.Children.Add(button);
            }
            Border card = Ui.Card(panel);
            card.Margin = new Thickness(0, 0, 0, 10);
            return card;
        }

        private Border BuildEmptyMountsCard()
        {
            StackPanel panel = new StackPanel();
            panel.Margin = new Thickness(30, 34, 30, 34);
            TextBlock title = Ui.Label("还没有挂载任何存储", 18, Ui.Text, FontWeights.SemiBold);
            title.HorizontalAlignment = HorizontalAlignment.Center;
            panel.Children.Add(title);
            TextBlock text = Ui.Wrap("可以添加本机目录，也可以连接 WebDAV、123 云盘、115 开放平台等网盘。添加后文件列表会立即刷新。", 12, Ui.Muted);
            text.TextAlignment = TextAlignment.Center;
            text.HorizontalAlignment = HorizontalAlignment.Center;
            text.Margin = new Thickness(0, 8, 0, 18);
            panel.Children.Add(text);
            Button add = Ui.PrimaryButton("添加第一个存储");
            add.Width = 156;
            add.HorizontalAlignment = HorizontalAlignment.Center;
            add.Click += delegate { OpenAddStorageDialog(); };
            panel.Children.Add(add);
            Border card = Ui.Card(panel);
            card.Margin = new Thickness(0, 0, 0, 10);
            return card;
        }

        private Border BuildStorageCard(StorageInfo storage)
        {
            Grid grid = new Grid();
            grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            StackPanel left = new StackPanel();
            left.Margin = new Thickness(18, 14, 10, 14);
            StackPanel line = new StackPanel();
            line.Orientation = Orientation.Horizontal;
            TextBlock path = Ui.Label(storage.MountPath, 17, Ui.Text, FontWeights.Bold);
            path.VerticalAlignment = VerticalAlignment.Center;
            path.Margin = new Thickness(0, 0, 10, 0);
            line.Children.Add(path);
            Border driverPill = Ui.Pill(storage.DriverLabel, Ui.Accent);
            driverPill.Margin = new Thickness(0, 0, 7, 0);
            driverPill.VerticalAlignment = VerticalAlignment.Center;
            line.Children.Add(driverPill);
            Border statusPill = Ui.Pill(storage.Disabled ? "已禁用" : "已启用", storage.Disabled ? Ui.Red : Ui.Green);
            statusPill.Margin = new Thickness(0, 0, 7, 0);
            statusPill.VerticalAlignment = VerticalAlignment.Center;
            line.Children.Add(statusPill);
            if (storage.ReadOnly)
            {
                Border ro = Ui.Pill("只读", Ui.Amber);
                ro.VerticalAlignment = VerticalAlignment.Center;
                line.Children.Add(ro);
            }
            left.Children.Add(line);

            string details = "";
            if (!string.IsNullOrEmpty(storage.Remark)) details += storage.Remark + " · ";
            details += "排序 " + storage.Order + " · 容量 " + storage.Capacity;
            TextBlock detail = Ui.Label(details, 11, Ui.Muted, FontWeights.Normal);
            detail.Margin = new Thickness(0, 7, 0, 0);
            left.Children.Add(detail);
            Grid.SetColumn(left, 0);
            grid.Children.Add(left);

            StackPanel actions = new StackPanel();
            actions.Orientation = Orientation.Horizontal;
            actions.VerticalAlignment = VerticalAlignment.Center;
            actions.Margin = new Thickness(10, 14, 18, 14);

            Button edit = Ui.SmallButton("编辑", false);
            edit.Click += delegate { OpenEditStorageDialog(storage); };
            actions.Children.Add(edit);

            Button toggle = Ui.SmallButton(storage.Disabled ? "启用" : "禁用", false);
            toggle.Margin = new Thickness(6, 0, 0, 0);
            toggle.Click += delegate { ToggleStorage(storage); };
            actions.Children.Add(toggle);

            Button reload = Ui.SmallButton("重新加载", false);
            reload.Margin = new Thickness(6, 0, 0, 0);
            reload.Click += delegate { ReloadStorage(storage); };
            actions.Children.Add(reload);

            Button delete = Ui.SmallButton("删除", true);
            delete.Margin = new Thickness(6, 0, 0, 0);
            delete.Click += delegate { DeleteStorage(storage); };
            actions.Children.Add(delete);

            Grid.SetColumn(actions, 1);
            grid.Children.Add(actions);

            Border card = Ui.Card(grid);
            card.Margin = new Thickness(0, 0, 0, 10);
            return card;
        }

        private void RefreshStorages()
        {
            if (_backend.State != BackendState.Running)
            {
                _storagesLoaded = false;
                _hasEnabledStorage = false;
                RenderMounts();
                UpdateUi();
                return;
            }
            if (_storagesRefreshing) return;
            _storagesRefreshing = true;
            AdminApi.SetBase(_backend.Url);
            ThreadPool.QueueUserWorkItem(delegate
            {
                bool ok = StorageService.LoadStorages();
                string error = StorageService.LastError;
                if (ok)
                {
                    StorageService.LoadDrivers();
                }
                Dispatcher.BeginInvoke(new Action(delegate
                {
                    _storagesRefreshing = false;
                    _storagesLoaded = ok;
                    _storageError = ok ? "" : error;
                    if (ok)
                    {
                        _storageCount = StorageService.Storages.Count;
                        _hasEnabledStorage = StorageService.HasEnabledStorage;
                    }
                    else
                    {
                        _storageCount = 0;
                        _hasEnabledStorage = false;
                    }
                    RenderMounts();
                    if (ok && !_autoAddTriggered && !string.IsNullOrEmpty(TestMode.AutoAddLocal) && !_hasEnabledStorage)
                    {
                        _autoAddTriggered = true;
                        Dispatcher.BeginInvoke(new Action(delegate
                        {
                            StorageDialog dialog = new StorageDialog(this, null);
                            dialog.Show();
                            dialog.AutoFillLocal(TestMode.AutoAddLocal);
                            dialog.TriggerSave();
                            DispatcherTimer refreshTimer = new DispatcherTimer();
                            refreshTimer.Interval = TimeSpan.FromSeconds(3);
                            refreshTimer.Tick += delegate
                            {
                                refreshTimer.Stop();
                                RefreshStorages();
                            };
                            refreshTimer.Start();
                        }));
                    }
                    if (ok && !_dialogShotTriggered && !string.IsNullOrEmpty(TestMode.DialogShot)
                        && StorageService.DriversLoaded)
                    {
                        _dialogShotTriggered = true;
                        string folder = string.IsNullOrEmpty(TestMode.AutoAddLocal) ? AppPaths.FilesDir : TestMode.AutoAddLocal;
                        Dispatcher.BeginInvoke(new Action(delegate
                        {
                            StorageDialog dialog = new StorageDialog(this, null);
                            dialog.AutoFillLocal(folder);
                            dialog.CaptureToFile(TestMode.DialogShot);
                        }));
                    }
                    if (ok)
                    {
                        UpdateStorageSummary();
                    }
                    else if (!string.IsNullOrEmpty(error))
                    {
                        ShowToast("读取挂载失败：" + error, true);
                    }
                    UpdateUi();
                }));
            });
        }

        private void EnsureDriversThen(Action callback)
        {
            if (StorageService.DriversLoaded && StorageService.Drivers.Count > 0)
            {
                callback();
                return;
            }
            ShowToast("正在读取驱动列表…", false);
            ThreadPool.QueueUserWorkItem(delegate
            {
                bool ok = StorageService.LoadDrivers();
                string error = StorageService.LastError;
                Dispatcher.BeginInvoke(new Action(delegate
                {
                    if (ok) callback();
                    else ShowToast("驱动列表加载失败：" + error, true);
                }));
            });
        }

        private void OpenAddStorageDialog()
        {
            if (_backend.State != BackendState.Running)
            {
                ShowToast("请先启动 OpenList 服务。", true);
                return;
            }
            EnsureDriversThen(delegate
            {
                StorageDialog dialog = new StorageDialog(this, null);
                dialog.ShowDialog();
                if (dialog.Saved)
                {
                    ShowToast("挂载已添加，正在刷新文件列表…", false);
                    RefreshStorages();
                }
            });
        }

        private void OpenEditStorageDialog(StorageInfo storage)
        {
            EnsureDriversThen(delegate
            {
                StorageDialog dialog = new StorageDialog(this, storage);
                dialog.ShowDialog();
                if (dialog.Saved)
                {
                    ShowToast("挂载已更新。", false);
                    _webLoaded = false;
                    RefreshStorages();
                }
            });
        }

        private void ToggleStorage(StorageInfo storage)
        {
            bool enabling = storage.Disabled;
            ShowToast(enabling ? "正在启用挂载…" : "正在禁用挂载…", false);
            ThreadPool.QueueUserWorkItem(delegate
            {
                bool ok = enabling ? StorageService.Enable(storage.Id) : StorageService.Disable(storage.Id);
                string error = StorageService.LastError;
                Dispatcher.BeginInvoke(new Action(delegate
                {
                    if (ok)
                    {
                        ShowToast(enabling ? "已启用挂载 " + storage.MountPath : "已禁用挂载 " + storage.MountPath, false);
                        if (enabling) _webLoaded = false;
                        RefreshStorages();
                    }
                    else
                    {
                        ShowToast("操作失败：" + error, true);
                    }
                }));
            });
        }

        private void ReloadStorage(StorageInfo storage)
        {
            ShowToast("正在重新加载存储…", false);
            ThreadPool.QueueUserWorkItem(delegate
            {
                bool ok = StorageService.ReloadAll();
                string error = StorageService.LastError;
                Dispatcher.BeginInvoke(new Action(delegate
                {
                    if (ok)
                    {
                        ShowToast("已重新加载存储（" + storage.DriverLabel + "）。", false);
                        _webLoaded = false;
                        RefreshStorages();
                    }
                    else
                    {
                        ShowToast("重新加载失败：" + error, true);
                    }
                }));
            });
        }

        private void DeleteStorage(StorageInfo storage)
        {
            ConfirmDialog confirm = new ConfirmDialog(this, "删除挂载",
                "确定删除挂载 “" + storage.MountPath + "” 吗？\r\n这只移除挂载配置，不会删除网盘或本地目录里的文件。", "删除");
            confirm.ShowDialog();
            if (!confirm.Confirmed) return;
            ShowToast("正在删除挂载…", false);
            ThreadPool.QueueUserWorkItem(delegate
            {
                bool ok = StorageService.Delete(storage.Id);
                string error = StorageService.LastError;
                Dispatcher.BeginInvoke(new Action(delegate
                {
                    if (ok)
                    {
                        ShowToast("已删除挂载 " + storage.MountPath, false);
                        RefreshStorages();
                    }
                    else
                    {
                        ShowToast("删除失败：" + error, true);
                    }
                }));
            });
        }

        private void ShowToast(string message, bool error)
        {
            if (_toast == null) return;
            _toastText.Text = Strings.T(message);
            _toast.Background = error ? Ui.ToastErrorBg : Ui.ToastSuccessBg;
            _toast.BorderBrush = error ? Ui.Red : Ui.Green;
            _toastText.Foreground = error ? Ui.Red : Ui.Green;
            _toast.Visibility = Visibility.Visible;
            if (_toastTimer != null) _toastTimer.Stop();
            _toastTimer = new DispatcherTimer();
            _toastTimer.Interval = TimeSpan.FromSeconds(4);
            _toastTimer.Tick += delegate
            {
                _toastTimer.Stop();
                _toast.Visibility = Visibility.Collapsed;
            };
            _toastTimer.Start();
        }

        private Grid SettingRow(string title, string description, FrameworkElement control)
        {
            Grid row = new Grid();
            row.Margin = new Thickness(0, 12, 0, 12);
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            StackPanel left = new StackPanel();
            left.Children.Add(Ui.Label(title, 13.5, Ui.Text, FontWeights.SemiBold));
            TextBlock desc = Ui.Wrap(description, 11, Ui.Muted);
            desc.Margin = new Thickness(0, 4, 20, 0);
            left.Children.Add(desc);
            Grid.SetColumn(left, 0);
            row.Children.Add(left);

            control.VerticalAlignment = VerticalAlignment.Center;
            Grid.SetColumn(control, 1);
            row.Children.Add(control);
            return row;
        }

        private Grid AboutRow(string label, string value)
        {
            TextBlock text = Ui.Wrap(value, 12, Ui.Muted);
            return AboutRowControl(label, text);
        }

        private Grid AboutRowControl(string label, UIElement value)
        {
            Grid row = new Grid();
            row.Margin = new Thickness(0, 8, 0, 0);
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(120) });
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            TextBlock lab = Ui.Label(label, 12, Ui.Dim, FontWeights.Normal);
            Grid.SetColumn(lab, 0);
            row.Children.Add(lab);
            Grid.SetColumn(value, 1);
            row.Children.Add(value);
            return row;
        }

        private void OnLoaded(object sender, RoutedEventArgs e)
        {
            _timer.Start();
            ApplyNativeIcon();
            ScheduleIconRefresh();
            UpdateAutoStartUi();
            UpdateUi();
            BackendManager.CleanupStale();

            if (TestMode.Mounts) ShowPage(1);
            else if (_openSettings) ShowPage(2);
            else ShowPage(0);
            if (TestMode.LogShot) Dispatcher.BeginInvoke(new Action(delegate { if (_settingsScroll != null) _settingsScroll.ScrollToEnd(); }));
            if (TestMode.ThemeCycle)
            {
                DispatcherTimer themeTest = new DispatcherTimer();
                themeTest.Interval = TimeSpan.FromSeconds(2);
                themeTest.Tick += delegate
                {
                    themeTest.Stop();
                    Theme.SetMode(Theme.IsLight ? Theme.Dark : Theme.Light);
                };
                themeTest.Start();
            }

            ApplyPersistedUpdateState();
            if (!string.IsNullOrEmpty(TestMode.UpdateProgressShot))
            {
                RunUpdateProgressShot();
                return;
            }
            if (!string.IsNullOrEmpty(TestMode.UpdateShot) || !string.IsNullOrEmpty(TestMode.UpdateDownloadShot)
                || TestMode.UpdateCheckOnly)
            {
                DispatcherTimer updateTest = new DispatcherTimer();
                updateTest.Interval = TimeSpan.FromMilliseconds(1400);
                updateTest.Tick += delegate
                {
                    updateTest.Stop();
                    RunUpdateTest();
                };
                updateTest.Start();
            }
            else if (_updateState != null && _updateState.CanAutoCheck)
            {
                DispatcherTimer autoUpdate = new DispatcherTimer();
                autoUpdate.Interval = TimeSpan.FromSeconds(4);
                autoUpdate.Tick += delegate
                {
                    autoUpdate.Stop();
                    if (_updateState != null && _updateState.CanAutoCheck) CheckUpdate(false);
                };
                autoUpdate.Start();
            }

            if (_startMinimized && string.IsNullOrEmpty(_screenshotPath)) HideToTray(false);

            _backend.Start();

            if (!string.IsNullOrEmpty(_screenshotPath))
            {
                DispatcherTimer shot = new DispatcherTimer();
                shot.Interval = TimeSpan.FromSeconds(TestMode.ShotDelaySeconds);
                shot.Tick += delegate
                {
                    shot.Stop();
                    UpdateUi();
                    SaveScreenshot(_screenshotPath);
                    if (_shotExit) ExitApp();
                };
                shot.Start();
            }

            if (!string.IsNullOrEmpty(_trayShotPath))
            {
                DispatcherTimer trayShot = new DispatcherTimer();
                trayShot.Interval = TimeSpan.FromSeconds(4);
                trayShot.Tick += delegate
                {
                    trayShot.Stop();
                    _tray.ShowMenuDemo();
                    _tray.SaveMenuImage(_trayShotPath);
                    if (_shotExit) ExitApp();
                };
                trayShot.Start();
            }

            if (_demoTray)
            {
                DispatcherTimer demo = new DispatcherTimer();
                demo.Interval = TimeSpan.FromSeconds(2);
                demo.Tick += delegate
                {
                    demo.Stop();
                    _tray.ShowMenuDemo();
                };
                demo.Start();
            }
        }

        private void Timer_Tick(object sender, EventArgs e)
        {
            _tick++;
            if (_tick % 5 == 0) UpdateUi();
            else UpdatePrimaryUi();
        }

        private void OnBackendStateChanged(object sender, EventArgs e)
        {
            Dispatcher.BeginInvoke(new Action(delegate
            {
                if (_backend.State != BackendState.Running)
                {
                    _webLoaded = false;
                    _storagesLoaded = false;
                    _hasEnabledStorage = false;
                    _storageError = "";
                    try { _browser.Visibility = Visibility.Collapsed; } catch { }
                }
                else if (!_storagesLoaded)
                {
                    RefreshStorages();
                }
                UpdateUi();
            }));
        }

        private void OnBackendReady(object sender, EventArgs e)
        {
            Dispatcher.BeginInvoke(new Action(delegate
            {
                AdminApi.SetBase(_backend.Url);
                RefreshStorages();
                if (_initWatchdog != null) _initWatchdog.Stop();
                _initWatchdog = new DispatcherTimer();
                _initWatchdog.Interval = TimeSpan.FromSeconds(15);
                _initWatchdog.Tick += delegate
                {
                    _initWatchdog.Stop();
                    RefreshStorages();
                };
                _initWatchdog.Start();
                UpdateLanDisplay();
                ProbeLan();
                if (_openBrowserWhenReady)
                {
                    _openBrowserWhenReady = false;
                    OpenUrl(_backend.Url + "/");
                }
                else if (_openLanWhenReady)
                {
                    _openLanWhenReady = false;
                    OpenLanExternal();
                }
                UpdateUi();
            }));
        }

        private void OnInitializerCompleted(object sender, EventArgs e)
        {
            Dispatcher.BeginInvoke(new Action(delegate
            {
                if (_initWatchdog != null) _initWatchdog.Stop();
                RefreshStorages();
                UpdateUi();
            }));
        }

        private void OnBackendVersionChanged(object sender, EventArgs e)
        {
            Dispatcher.BeginInvoke(new Action(UpdateUi));
        }

        private void NavigateWeb()
        {
            if (_backend.State != BackendState.Running || string.IsNullOrEmpty(_backend.Url)) return;
            if (!_storagesLoaded || !_hasEnabledStorage) return;
            try
            {
                string url = _backend.Url + "/assets/compat/compat.html?osc=" + DateTime.Now.Ticks;
                _webLoaded = true;
                _browser.Visibility = Visibility.Visible;
                _webOverlay.Visibility = Visibility.Collapsed;
                _browser.Navigate(new Uri(url));
                _lblWebStatus.Text = "兼容模式 · " + IeHelper.Describe();
                ScheduleIconRefresh();
                Logger.Info("内嵌浏览器加载：" + url);
            }
            catch (Exception ex)
            {
                _webLoaded = false;
                Logger.Error("内嵌浏览器加载失败：" + ex.Message);
                ShowOverlay("内嵌浏览器不可用", "请点击“在浏览器打开”使用系统浏览器。" + ex.Message, "重试", OverlayAction.Retry);
            }
        }

        private void Browser_Navigating(object sender, NavigatingCancelEventArgs e)
        {
            try
            {
                Uri uri = e.Uri;
                if (uri == null) return;
                if (string.Equals(uri.Scheme, "about", StringComparison.OrdinalIgnoreCase)) return;
                bool local = string.Equals(uri.Host, "127.0.0.1", StringComparison.OrdinalIgnoreCase)
                    || string.Equals(uri.Host, "localhost", StringComparison.OrdinalIgnoreCase);
                if (local)
                {
                    string path = uri.AbsolutePath;
                    if (path.StartsWith("/assets/compat/index.html", StringComparison.OrdinalIgnoreCase))
                    {
                        // The official backend cannot serve directory index.html under /assets;
                        // stay on the working compat entry instead of falling back to the SPA.
                        e.Cancel = true;
                        return;
                    }
                    if (path.StartsWith("/compat/", StringComparison.OrdinalIgnoreCase)) return;
                    if (path.StartsWith("/assets/", StringComparison.OrdinalIgnoreCase)) return;
                    if (path.StartsWith("/api/", StringComparison.OrdinalIgnoreCase)) return;
                    e.Cancel = true;
                    OpenExternal();
                    return;
                }
                e.Cancel = true;
                OpenUrl(uri.ToString());
            }
            catch (Exception ex)
            {
                Logger.Warn("导航拦截异常：" + ex.Message);
            }
        }

        private void Browser_LoadCompleted(object sender, NavigationEventArgs e)
        {
            SuppressScriptErrors();
            _lblWebStatus.Text = "已加载 · " + IeHelper.Describe();
            ScheduleIconRefresh();
        }

        private void Browser_Navigated(object sender, NavigationEventArgs e)
        {
            SuppressScriptErrors();
            ScheduleIconRefresh();
        }

        /// <summary>IE updates the top-level window icon from the page favicon on some systems.</summary>
        private void ApplyNativeIcon()
        {
            try
            {
                IntPtr hwnd = new System.Windows.Interop.WindowInteropHelper(this).Handle;
                if (hwnd == IntPtr.Zero) return;
                if (_appIconLarge == null)
                {
                    using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("OpenStarCloud.Resources.app.ico"))
                    {
                        if (s != null) _appIconLarge = new System.Drawing.Icon(s, new System.Drawing.Size(32, 32));
                    }
                }
                if (_appIconSmall == null)
                {
                    using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("OpenStarCloud.Resources.app.ico"))
                    {
                        if (s != null) _appIconSmall = new System.Drawing.Icon(s, new System.Drawing.Size(16, 16));
                    }
                }
                if (_appIconLarge != null) Native.SendMessage(hwnd, 0x0080, (IntPtr)1, _appIconLarge.Handle);
                if (_appIconSmall != null) Native.SendMessage(hwnd, 0x0080, (IntPtr)0, _appIconSmall.Handle);
            }
            catch (Exception ex)
            {
                Logger.Warn("设置窗口图标失败：" + ex.Message);
            }
        }

        private void ScheduleIconRefresh()
        {
            if (_iconTimer == null)
            {
                _iconTimer = new DispatcherTimer();
                _iconTimer.Interval = TimeSpan.FromMilliseconds(650);
                _iconTimer.Tick += delegate
                {
                    _iconTicks++;
                    ApplyNativeIcon();
                    if (_iconTicks >= 5) _iconTimer.Stop();
                };
            }
            _iconTicks = 0;
            _iconTimer.Stop();
            _iconTimer.Start();
        }

        private void SuppressScriptErrors()
        {
            try
            {
                FieldInfo field = typeof(WebBrowser).GetField("_axIWebBrowser2",
                    BindingFlags.Instance | BindingFlags.NonPublic);
                if (field == null) return;
                object ax = field.GetValue(_browser);
                if (ax == null) return;
                ax.GetType().InvokeMember("Silent", BindingFlags.SetProperty, null, ax, new object[] { true });
            }
            catch { }
        }

        private void UpdatePrimaryUi()
        {
            if (_backend.State == BackendState.Running)
            {
                int mem = _backend.MemoryMb;
                _lblMemory.Text = mem > 0 ? mem + " MB" : "—";
            }
        }

        private void UpdateUi()
        {
            BackendState state = _backend.State;
            SolidColorBrush color;
            string text;
            switch (state)
            {
                case BackendState.Running:
                    color = Ui.Green; text = "运行中"; break;
                case BackendState.Starting:
                    color = Ui.Amber; text = "启动中…"; break;
                case BackendState.Error:
                    color = Ui.Red; text = "异常"; break;
                default:
                    color = Ui.Dim; text = "已停止"; break;
            }

            _dot.Fill = color;
            _sideDot.Fill = color;
            _lblStateText.Text = text;
            _lblStateText.Foreground = color;
            _lblSideState.Text = text;
            _lblTitleState.Text = text;
            _lblTitleState.Foreground = color;
            _titlePill.Background = Ui.WithAlpha(color, 0x22);
            _titlePill.BorderBrush = Ui.WithAlpha(color, 0x55);

            _lblAddress.Text = string.IsNullOrEmpty(_backend.Url) ? "—" : _backend.Url;
            UpdateLanDisplay();
            if (state != BackendState.Running)
            {
                SetLanPill("仅本机", Ui.Muted);
                if (_lblLanHint != null) _lblLanHint.Text = "后端未运行；启动服务后检测局域网访问。";
            }
            _lblVersion.Text = string.IsNullOrEmpty(_backend.Version) ? (state == BackendState.Starting ? "读取中…" : "—") : _backend.Version;
            _lblAboutBackend.Text = string.IsNullOrEmpty(_backend.Version) ? "OpenList（等待读取）" : "OpenList " + _backend.Version;
            int mem = _backend.MemoryMb;
            _lblMemory.Text = mem > 0 ? mem + " MB" : "—";
            _lblSidePort.Text = _backend.Port > 0 ? "端口 " + _backend.Port : "端口 —";

            _btnStart.IsEnabled = state == BackendState.Stopped || state == BackendState.Error;
            _btnStop.IsEnabled = state == BackendState.Running || state == BackendState.Starting;
            _btnRestart.IsEnabled = state != BackendState.Starting;
            _btnOpen.IsEnabled = true;
            if (_btnOpenLan != null) _btnOpenLan.IsEnabled = !string.IsNullOrEmpty(_lanIp) && _backend.Port > 0;

            if (string.IsNullOrEmpty(_txtPort.Text) || !_txtPort.IsFocused)
            {
                int configured = _backend.Port > 0 ? _backend.Port : ConfigBuilder.ReadConfiguredPort();
                _txtPort.Text = configured.ToString();
            }

            UpdateStorageSummary();
            Strings.Apply(this);
        }

        private void ShowOverlay(string title, string message, string buttonText, OverlayAction action)
        {
            _overlayTitle.Text = title;
            _overlayText.Text = message;
            _overlayAction = action;
            _btnOverlayStart.Content = string.IsNullOrEmpty(buttonText) ? "启动服务" : buttonText;
            _btnOverlayStart.Visibility = action == OverlayAction.None ? Visibility.Collapsed : Visibility.Visible;
        }

        private void HandleOverlayAction()
        {
            switch (_overlayAction)
            {
                case OverlayAction.Start:
                    _backend.Start();
                    UpdateUi();
                    break;
                case OverlayAction.Retry:
                    ThreadPool.QueueUserWorkItem(delegate { _backend.Restart(); });
                    break;
                case OverlayAction.AddStorage:
                    ShowPage(1);
                    OpenAddStorageDialog();
                    break;
                case OverlayAction.ManageStorages:
                    ShowPage(1);
                    break;
                case OverlayAction.RefreshStorages:
                    RefreshStorages();
                    break;
            }
        }

        private void OpenExternal()
        {
            if (_backend.State != BackendState.Running || string.IsNullOrEmpty(_backend.Url))
            {
                _openBrowserWhenReady = true;
                _backend.Start();
                ShowToast("正在启动服务，启动后将用默认浏览器打开。", false);
                return;
            }
            OpenUrl(_backend.Url + "/");
        }

        private void OpenLanExternal()
        {
            string ip = LanHelper.Primary();
            if (string.IsNullOrEmpty(ip))
            {
                ShowToast("未检测到局域网 IPv4。", true);
                return;
            }
            if (_backend.State != BackendState.Running || _backend.Port <= 0)
            {
                _openLanWhenReady = true;
                _backend.Start();
                ShowToast("正在启动服务，启动后将用局域网地址打开。", false);
                return;
            }
            OpenUrl("http://" + ip + ":" + _backend.Port + "/");
        }

        private void OpenUrl(string url)
        {
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo(url);
                psi.UseShellExecute = true;
                Process.Start(psi);
            }
            catch (Exception ex)
            {
                Logger.Warn("打开浏览器失败：" + ex.Message);
            }
        }

        private void SaveScreenshot(string path)
        {
            try
            {
                UpdateLayout();
                int width = (int)Math.Max(1, ActualWidth);
                int height = (int)Math.Max(1, ActualHeight);

                RenderTargetBitmap chrome = new RenderTargetBitmap(width, height, 96, 96, PixelFormats.Pbgra32);
                chrome.Render(this);

                int pageX = 0;
                int pageY = 0;
                int pageW = 0;
                int pageH = 0;
                BitmapSource page = null;
                if (_pageIndex == 0 && _webLoaded && _browser.Visibility == Visibility.Visible)
                {
                    page = CaptureEmbeddedPage(out pageX, out pageY, out pageW, out pageH);
                }

                DrawingVisual visual = new DrawingVisual();
                using (DrawingContext dc = visual.RenderOpen())
                {
                    dc.DrawImage(chrome, new Rect(0, 0, width, height));
                    if (page != null && pageW > 0 && pageH > 0)
                    {
                        dc.DrawImage(page, new Rect(pageX, pageY, pageW, pageH));
                    }
                }

                RenderTargetBitmap final = new RenderTargetBitmap(width, height, 96, 96, PixelFormats.Pbgra32);
                final.Render(visual);

                PngBitmapEncoder encoder = new PngBitmapEncoder();
                encoder.Frames.Add(BitmapFrame.Create(final));
                using (FileStream stream = new FileStream(path, FileMode.Create, FileAccess.Write))
                {
                    encoder.Save(stream);
                }
                Logger.Info("界面截图已保存：" + path);
            }
            catch (Exception ex)
            {
                Logger.Error("界面截图失败：" + ex);
            }
        }

        /// <summary>PrintWindow the IE child HWND and return it in window DIP coordinates.</summary>
        private BitmapSource CaptureEmbeddedPage(out int x, out int y, out int w, out int h)
        {
            x = 0; y = 0; w = 0; h = 0;
            try
            {
                IntPtr main = new System.Windows.Interop.WindowInteropHelper(this).Handle;
                IntPtr child = FindIeChild(main);
                if (child == IntPtr.Zero) return null;

                Native.RECT childRect;
                if (!Native.GetWindowRect(child, out childRect)) return null;

                // Position by the WPF control's layout slot; the IE child HWND can be a few
                // pixels offset because of the native host window.
                Point origin = _browser.TranslatePoint(new Point(0, 0), this);
                x = (int)Math.Round(origin.X);
                y = (int)Math.Round(origin.Y);
                w = (int)Math.Round(_browser.ActualWidth);
                h = (int)Math.Round(_browser.ActualHeight);
                if (w <= 0 || h <= 0) return null;

                using (System.Drawing.Bitmap bmp = new System.Drawing.Bitmap(
                    Math.Max(1, childRect.Right - childRect.Left),
                    Math.Max(1, childRect.Bottom - childRect.Top),
                    System.Drawing.Imaging.PixelFormat.Format32bppArgb))
                {
                    using (System.Drawing.Graphics g = System.Drawing.Graphics.FromImage(bmp))
                    {
                        IntPtr dc = g.GetHdc();
                        Native.PrintWindow(child, dc, 0);
                        g.ReleaseHdc(dc);
                    }
                    IntPtr hBitmap = bmp.GetHbitmap();
                    try
                    {
                        BitmapSource source = System.Windows.Interop.Imaging.CreateBitmapSourceFromHBitmap(
                            hBitmap, IntPtr.Zero, Int32Rect.Empty, BitmapSizeOptions.FromEmptyOptions());
                        source.Freeze();
                        return source;
                    }
                    finally
                    {
                        Native.DeleteObject(hBitmap);
                    }
                }
            }
            catch (Exception ex)
            {
                Logger.Warn("捕捉内嵌页面失败：" + ex.Message);
                return null;
            }
        }

        private static IntPtr FindIeChild(IntPtr parent)
        {
            IntPtr best = IntPtr.Zero;
            int bestArea = 0;
            Native.EnumChildWindows(parent, delegate(IntPtr hwnd, IntPtr lparam)
            {
                StringBuilder name = new StringBuilder(256);
                Native.GetClassName(hwnd, name, name.Capacity);
                string cls = name.ToString();
                if (cls.IndexOf("Internet Explorer_Server", StringComparison.OrdinalIgnoreCase) >= 0
                    || cls.IndexOf("Shell Embedding", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    Native.RECT r;
                    if (Native.GetWindowRect(hwnd, out r))
                    {
                        int area = (r.Right - r.Left) * (r.Bottom - r.Top);
                        if (area > bestArea)
                        {
                            bestArea = area;
                            best = hwnd;
                        }
                    }
                }
                return true;
            }, IntPtr.Zero);
            return best;
        }

        private static class Native
        {
            public delegate bool EnumProc(IntPtr hwnd, IntPtr lparam);

            [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
            public struct RECT { public int Left, Top, Right, Bottom; }

            [System.Runtime.InteropServices.DllImport("user32.dll")]
            public static extern bool EnumChildWindows(IntPtr parent, EnumProc callback, IntPtr lparam);

            [System.Runtime.InteropServices.DllImport("user32.dll", CharSet = System.Runtime.InteropServices.CharSet.Auto)]
            public static extern int GetClassName(IntPtr hwnd, StringBuilder buffer, int length);

            [System.Runtime.InteropServices.DllImport("user32.dll")]
            public static extern bool GetWindowRect(IntPtr hwnd, out RECT rect);

            [System.Runtime.InteropServices.DllImport("user32.dll")]
            public static extern bool PrintWindow(IntPtr hwnd, IntPtr dc, uint flags);

            [System.Runtime.InteropServices.DllImport("user32.dll", CharSet = System.Runtime.InteropServices.CharSet.Auto)]
            public static extern IntPtr SendMessage(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam);

            [System.Runtime.InteropServices.DllImport("gdi32.dll")]
            public static extern bool DeleteObject(IntPtr handle);
        }

        private void UpdateAutoStartUi()
        {
            bool on = AutoStart.IsEnabled;
            _btnAutoStart.Content = on ? "已开启" : "已关闭";
            _btnAutoStart.Foreground = on ? Ui.Green : Ui.Muted;
        }

        private void SavePort()
        {
            int port;
            if (!int.TryParse(_txtPort.Text.Trim(), out port) || port < 1024 || port > 65000)
            {
                ShowToast("端口需为 1024–65000 之间的整数。", true);
                return;
            }
            _btnPortSave.IsEnabled = false;
            _lblPortHint.Text = "正在重启服务…";
            int oldPort = _backend.Port;
            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    _backend.Stop();
                    ConfigBuilder.Write(port);
                    _backend.Start();
                }
                catch (Exception ex)
                {
                    Logger.Error("切换端口失败：" + ex.Message);
                }
                Dispatcher.BeginInvoke(new Action(delegate
                {
                    _btnPortSave.IsEnabled = true;
                    _lblPortHint.Text = _backend.Port > 0 && _backend.Port != oldPort
                        ? "已切换到端口 " + _backend.Port
                        : "端口已保存";
                    UpdateUi();
                }));
            });
        }

        private void ClearLogs()
        {
            ConfirmDialog confirm = new ConfirmDialog(this, "清空日志",
                "确定清空运行日志吗？该操作不会删除文件数据。", "清空");
            confirm.ShowDialog();
            if (!confirm.Confirmed) return;
            string[] files = new string[]
            {
                AppPaths.AppLog, AppPaths.AppLog + ".1",
                AppPaths.OpenListLog, AppPaths.OpenListLog + ".1"
            };
            for (int i = 0; i < files.Length; i++)
            {
                try { if (File.Exists(files[i])) File.WriteAllText(files[i], "", new UTF8Encoding(false)); }
                catch { }
            }
            Logger.Info("用户清空了运行日志");
            ShowToast("日志已清空。", false);
        }

        private void CheckUpdate(bool manual)
        {
            if (_checkingUpdate) return;
            _checkingUpdate = true;
            int checkId = ++_updateCheckId;
            if (_btnCheckUpdate != null) _btnCheckUpdate.IsEnabled = false;
            if (_lblUpdateStatus != null) _lblUpdateStatus.Text = UpdateStatusText("正在检查更新…", null);

            // 手动检查：立刻弹出同一个窗口播动画（静音；播完而检查未完时定格最后一帧）；
            // 结果到达后就在这个窗口里切换成结果界面，不再弹第二个窗口。
            UpdateProgressWindow progress = manual ? ShowUpdateProgress() : null;

            UpdateChecker.CheckAsync(delegate(UpdateInfo info)
            {
                Dispatcher.BeginInvoke(new Action(delegate
                {
                    if (checkId != _updateCheckId) return; // 已超时/被新一次检查取代
                    _checkingUpdate = false;
                    _updateCheckId++;
                    if (_btnCheckUpdate != null) _btnCheckUpdate.IsEnabled = true;
                    if (manual && progress != null)
                    {
                        _updateProgress = null;
                        progress.ShowResult(info);
                    }
                    else
                    {
                        CloseUpdateProgress();
                    }
                    OnUpdateChecked(info, manual);
                }));
            });
        }

        private UpdateProgressWindow ShowUpdateProgress()
        {
            CloseUpdateProgress();
            try
            {
                UpdateProgressWindow progress = new UpdateProgressWindow(this);
                progress.Timeout += delegate
                {
                    _updateProgress = null;
                    _updateCheckId++;          // 让迟到的检查结果不再弹结果
                    _checkingUpdate = false;
                    if (_btnCheckUpdate != null) _btnCheckUpdate.IsEnabled = true;
                    if (_lblUpdateStatus != null) _lblUpdateStatus.Text = UpdateStatusText("检查更新超时", null);
                    ShowToast("检查更新超时，请稍后重试。", true);
                };
                _updateProgress = progress;
                progress.Show();
                return progress;
            }
            catch (Exception ex)
            {
                Logger.Warn("更新动画窗口打开失败：" + ex.Message);
                _updateProgress = null;
                return null;
            }
        }

        private void CloseUpdateProgress()
        {
            UpdateProgressWindow progress = _updateProgress;
            _updateProgress = null;
            if (progress == null) return;
            try { progress.Close(); }
            catch { }
        }

        /// <summary>Test hook: show the update animation window, capture it, exit.</summary>
        private void RunUpdateProgressShot()
        {
            UpdateProgressWindow progress = new UpdateProgressWindow(this);
            _updateProgress = progress;
            progress.Show();
            DispatcherTimer shot = new DispatcherTimer();
            int delay = Math.Max(4, TestMode.ShotDelaySeconds);
            shot.Interval = TimeSpan.FromSeconds(delay);
            shot.Tick += delegate
            {
                shot.Stop();
                CaptureUpdateProgress(progress, TestMode.UpdateProgressShot);
                CloseUpdateProgress();
                if (_shotExit) ExitApp();
            };
            shot.Start();
        }

        private void CaptureUpdateProgress(Window window, string path)
        {
            try
            {
                double dpiX = 1.0;
                double dpiY = 1.0;
                PresentationSource source = PresentationSource.FromVisual(window);
                if (source != null && source.CompositionTarget != null)
                {
                    dpiX = source.CompositionTarget.TransformToDevice.M11;
                    dpiY = source.CompositionTarget.TransformToDevice.M22;
                }
                System.Windows.Point origin = window.PointToScreen(new System.Windows.Point(0, 0));
                int width = Math.Max(1, (int)Math.Ceiling(window.ActualWidth * dpiX));
                int height = Math.Max(1, (int)Math.Ceiling(window.ActualHeight * dpiY));
                using (System.Drawing.Bitmap bmp = new System.Drawing.Bitmap(width, height))
                {
                    using (System.Drawing.Graphics g = System.Drawing.Graphics.FromImage(bmp))
                    {
                        g.CopyFromScreen((int)origin.X, (int)origin.Y, 0, 0,
                            new System.Drawing.Size(width, height));
                    }
                    string dir = System.IO.Path.GetDirectoryName(path);
                    if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
                    bmp.Save(path, System.Drawing.Imaging.ImageFormat.Png);
                }
                Logger.Info("更新动画窗口截图已保存：" + path);
            }
            catch (Exception ex)
            {
                Logger.Warn("更新动画窗口截图失败：" + ex.Message);
            }
        }

        private void OnUpdateChecked(UpdateInfo info, bool manual)
        {
            if (_updateState == null) _updateState = new UpdateState();
            _updateState.LastCheckUtc = DateTime.UtcNow;
            if (info.Ok)
            {
                _updateState.LatestVersion = info.Version;
                _updateState.LatestCode = info.VersionCode;
                _latestUpdate = info.IsNewer ? info : null;
            }
            _updateState.Save();

            if (_lblUpdateStatus != null)
            {
                _lblUpdateStatus.Text = UpdateStatusText(info.Message, info);
                _lblUpdateStatus.Foreground = info.Ok ? (info.IsNewer ? Ui.Text : Ui.Muted) : Ui.Red;
            }
            ShowUpdateDot(info.Ok && info.IsNewer, info.Version);

            // 手动检查的界面由那个窗口自己负责（结果就地展示）；这里只更新状态行/红点。
            if (manual) return;

            if (!info.Ok) return;
            if (!info.IsNewer) return;

            // Startup: silent check, only red dot + at most one toast per 24h.
            if (_updateState.CanPrompt)
            {
                _updateState.LastPromptUtc = DateTime.UtcNow;
                _updateState.Save();
                ShowToast("发现新版本 v" + info.Version + "，可在设置中检查更新。", false);
            }
        }


        private void ApplyPersistedUpdateState()
        {
            if (_updateState == null) return;
            bool newer = _updateState.LatestCode > (TestMode.UpdateCurrentCode > 0 ? TestMode.UpdateCurrentCode : AppInfo.VersionCode);
            ShowUpdateDot(newer, _updateState.LatestVersion);
            if (_updateState.HasChecked)
            {
                string result = newer
                    ? "发现新版本 v" + _updateState.LatestVersion + "，点击“检查更新”查看详情。"
                    : "当前已是最新版本。";
                if (_lblUpdateStatus != null)
                    _lblUpdateStatus.Text = UpdateStatusText(result, null, _updateState.LastCheckUtc.ToLocalTime());
            }
        }

        private void ShowUpdateDot(bool show, string version)
        {
            if (_updateDot == null) return;
            _updateDot.Visibility = show ? Visibility.Visible : Visibility.Collapsed;
            _updateDot.ToolTip = show && !string.IsNullOrEmpty(version) ? "发现新版本 v" + version : "发现新版本";
        }

        private string UpdateStatusText(string result)
        {
            return UpdateStatusText(result, null);
        }

        private string UpdateStatusText(string result, UpdateInfo info)
        {
            return UpdateStatusText(result, info, info != null ? info.CheckedAt : DateTime.Now);
        }

        private string UpdateStatusText(string result, UpdateInfo info, DateTime checkedAt)
        {
            string latest = info != null && info.Ok ? "v" + info.Version : "—";
            if (info == null && _updateState != null && _updateState.LatestCode > 0) latest = "v" + _updateState.LatestVersion;
            string time = checkedAt == DateTime.MinValue ? "尚未检查" : checkedAt.ToString("yyyy-MM-dd HH:mm:ss");
            return "当前版本：v" + (string.IsNullOrEmpty(TestMode.UpdateCurrentVersion) ? AppInfo.Version : TestMode.UpdateCurrentVersion) + "\n" +
                   "最新版本：" + latest + "\n" +
                   "检查时间：" + time + "\n" +
                   "结果：" + result;
        }

        private void OpenUpdateDialog(UpdateInfo info, bool autoDownloadOnly, string captureOnVerified)
        {
            UpdateDialog dialog = new UpdateDialog(this, info, autoDownloadOnly, captureOnVerified);
            dialog.Closed += delegate
            {
                if (_updateTestRunning)
                {
                    _updateTestRunning = false;
                    Dispatcher.BeginInvoke(new Action(delegate
                    {
                        if (_shotExit) ExitApp();
                    }));
                }
            };
            dialog.ShowDialog();
        }

        private void RunUpdateTest()
        {
            _updateTestRunning = true;
            bool wantDownload = !string.IsNullOrEmpty(TestMode.UpdateDownloadShot);
            bool wantDialog = wantDownload || !string.IsNullOrEmpty(TestMode.UpdateShot);
            UpdateChecker.CheckAsync(delegate(UpdateInfo info)
            {
                Dispatcher.BeginInvoke(new Action(delegate
                {
                    OnUpdateChecked(info, false);
                    if (info.Ok && info.IsNewer)
                    {
                        if (wantDialog)
                        {
                            if (wantDownload)
                            {
                                UpdateDialog d = new UpdateDialog(this, info, true, TestMode.UpdateDownloadShot);
                                d.Closed += delegate
                                {
                                    _updateTestRunning = false;
                                    Dispatcher.BeginInvoke(new Action(delegate { if (_shotExit) ExitApp(); }));
                                };
                                d.Show();
                            }
                            else
                            {
                                UpdateDialog d = new UpdateDialog(this, info, false, "");
                                d.Closed += delegate
                                {
                                    _updateTestRunning = false;
                                    Dispatcher.BeginInvoke(new Action(delegate { if (_shotExit) ExitApp(); }));
                                };
                                d.Show();
                                DispatcherTimer cap = new DispatcherTimer();
                                cap.Interval = TimeSpan.FromMilliseconds(1200);
                                cap.Tick += delegate
                                {
                                    cap.Stop();
                                    d.CaptureToFile(TestMode.UpdateShot);
                                    d.Close();
                                };
                                cap.Start();
                            }
                        }
                        else
                        {
                            _updateTestRunning = false;
                            if (_shotExit && string.IsNullOrEmpty(_screenshotPath)
                                && string.IsNullOrEmpty(TestMode.UpdateShot)
                                && string.IsNullOrEmpty(TestMode.UpdateDownloadShot)) ExitApp();
                        }
                    }
                    else
                    {
                        _updateTestRunning = false;
                        if (_shotExit && string.IsNullOrEmpty(_screenshotPath)) ExitApp();
                    }
                }));
            });
        }

        private void ShowPage(int page)
        {
            _pageIndex = page;
            if (_pageHome == null || _pageMounts == null || _pageSettings == null) return;
            _pageHome.Visibility = page == 0 ? Visibility.Visible : Visibility.Collapsed;
            _pageMounts.Visibility = page == 1 ? Visibility.Visible : Visibility.Collapsed;
            _pageSettings.Visibility = page == 2 ? Visibility.Visible : Visibility.Collapsed;
            SetNav(_btnNavHome, page == 0);
            SetNav(_btnNavMounts, page == 1);
            SetNav(_btnNavSettings, page == 2);
            if (page == 1 && _backend.State == BackendState.Running) RefreshStorages();
            Strings.Apply(this);
        }

        private static void SetNav(Button button, bool active)
        {
            if (button == null) return;
            button.Background = active ? Ui.NavActive : Brushes.Transparent;
            button.Foreground = active ? Ui.Text : Ui.Muted;
        }

        private void HideToTray(bool notify)
        {
            Logger.Info("隐藏窗口到托盘（notify=" + notify + "）");
            Hide();
            ShowInTaskbar = false;
            if (notify && _tray != null) _tray.ShowBalloonOnce();
        }

        private void ShowFromTray()
        {
            Logger.Info("从托盘恢复窗口");
            if (!IsVisible) Show();
            ShowInTaskbar = true;
            WindowState = WindowState.Normal;
            Activate();
            Topmost = true;
            Topmost = false;
            Focus();
        }

        /// <summary>Called by a second instance via the named event.</summary>
        public void ActivateFromSecondInstance()
        {
            ShowFromTray();
            ShowPage(0);
        }

        /// <summary>Called by the --shutdown control event.</summary>
        public void ExitFromControl()
        {
            ExitApp();
        }

        private void OnClosing(object sender, System.ComponentModel.CancelEventArgs e)
        {
            Logger.Info("收到窗口关闭事件（exiting=" + _exiting + "）");
            CloseUpdateProgress();
            if (_exiting) return;
            e.Cancel = true;
            HideToTray(true);
        }

        private void OnClosed(object sender, EventArgs e)
        {
            try { _timer.Stop(); } catch { }
            try { if (_initWatchdog != null) _initWatchdog.Stop(); } catch { }
            try { Initializer.Completed -= OnInitializerCompleted; } catch { }
            try { if (_tray != null) _tray.Dispose(); } catch { }
            try { _backend.Dispose(); } catch { }
        }

        private RadioButton MakeLanguageRadio(string text, string mode)
        {
            RadioButton r = new RadioButton();
            r.Content = Strings.T(text);
            r.Tag = mode;
            r.GroupName = "osc-language";
            r.Foreground = Ui.Text;
            r.FontFamily = Ui.Font;
            r.FontSize = 12.5;
            r.Margin = new Thickness(0, 0, 18, 0);
            r.VerticalAlignment = VerticalAlignment.Center;
            r.Checked += delegate
            {
                if (!_langReady) return;
                if (mode == Strings.Mode) return;
                Strings.SetMode(mode);
                MessageBox.Show(Strings.T("语言已切换，应用将重启。"), "OpenStarCloud",
                    MessageBoxButton.OK, MessageBoxImage.Information);
                RestartForLanguage();
            };
            return r;
        }

        private RadioButton MakeThemeRadio(string text, string mode)
        {
            RadioButton r = new RadioButton();
            r.Content = Strings.T(text);
            r.Tag = mode;
            r.GroupName = "osc-theme";
            r.Foreground = Ui.Text;
            r.FontFamily = Ui.Font;
            r.FontSize = 12.5;
            r.Margin = new Thickness(0, 0, 18, 0);
            r.VerticalAlignment = VerticalAlignment.Center;
            r.Checked += delegate
            {
                if (!_themeReady) return;
                if (mode == Theme.Mode) return;
                Theme.SetMode(mode);
            };
            return r;
        }

        private void RebuildForTheme()
        {
            if (_exiting) return;
            int page = _pageIndex;
            Content = null;
            BuildUi();
            Strings.Apply(this);
            ShowPage(page);
            UpdateUi();
        }

        private void LoadLogPreview()
        {
            if (_logPreview == null) return;
            try
            {
                if (!File.Exists(AppPaths.AppLog))
                {
                    _logPreview.Text = Strings.T("暂无日志。");
                    return;
                }
                string[] lines = File.ReadAllLines(AppPaths.AppLog, Encoding.UTF8);
                int start = Math.Max(0, lines.Length - 50);
                StringBuilder sb = new StringBuilder();
                for (int i = start; i < lines.Length; i++)
                {
                    if (sb.Length > 0) sb.Append("\r\n");
                    sb.Append(lines[i]);
                }
                _logPreview.Text = sb.ToString();
                _logPreview.ScrollToEnd();
            }
            catch (Exception ex)
            {
                _logPreview.Text = ex.Message;
            }
        }

        private void RestartForLanguage()
        {
            try
            {
                string exe = AppPaths.ExePath;
                ProcessStartInfo psi = new ProcessStartInfo("cmd.exe",
                    "/c ping -n 5 127.0.0.1 >nul & start \"\" \"" + exe + "\" --settings");
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                psi.WindowStyle = ProcessWindowStyle.Hidden;
                Process.Start(psi);
            }
            catch (Exception ex) { Logger.Warn("语言切换后重启失败：" + ex.Message); }
            ExitApp();
        }

        private void ExitApp()
        {
            if (_exiting) return;
            _exiting = true;
            Logger.Info("退出应用：停止后端并关闭托盘");
            try { _timer.Stop(); } catch { }
            try { if (_initWatchdog != null) _initWatchdog.Stop(); } catch { }
            try { _backend.Dispose(); } catch { }
            try { if (_tray != null) _tray.Dispose(); } catch { }
            Application.Current.Shutdown();
        }
    }
}
