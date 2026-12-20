using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;

namespace OpenStarCloud
{
    /// <summary>
    /// Single "Check for updates" window. While the check runs it shows the update animation
    /// (always muted; holds its last frame if the clip ends first). When the result arrives the
    /// same window switches to the legacy-style result view (status, version, size/source,
    /// release notes, Later / Download / Download &amp; install) instead of opening a second window.
    /// </summary>
    internal sealed class UpdateProgressWindow : Window
    {
        private const string AnimationResource = "OpenStarCloud.Resources.update-anim.mp4";
        private const int TimeoutSeconds = 30;
        private const int MediaSide = 300;

        private readonly MediaElement _media;
        private readonly Border _fallback;
        private readonly DispatcherTimer _watchdog;
        private bool _frozen;
        private bool _closed;

        // checking state
        private Grid _checkPanel;
        // result state
        private StackPanel _resultPanel;
        private TextBlock _status;
        private TextBlock _versionLine;
        private TextBlock _meta;
        private StackPanel _notesPanel;
        private ScrollViewer _noteScroll;
        private Border _notesBox;
        private TextBlock _progress;
        private ProgressBar _bar;
        private Button _later;
        private Button _download;
        private Button _downloadInstall;

        private UpdateInfo _info;
        private UpdateDownloader _downloader;
        private bool _verified;
        private bool _installing;
        private string _downloadedPath = "";

        /// <summary>Raised when the check did not finish within <see cref="TimeoutSeconds"/>.</summary>
        public event EventHandler Timeout;

        /// <summary>True once the clip reached its end (checking state).</summary>
        public bool Frozen
        {
            get { return _frozen; }
        }

        public UpdateProgressWindow(Window owner)
        {
            WindowStyle = WindowStyle.None;
            AllowsTransparency = true;
            Background = Brushes.Transparent;
            ResizeMode = ResizeMode.NoResize;
            ShowInTaskbar = false;
            WindowStartupLocation = owner == null ? WindowStartupLocation.CenterScreen : WindowStartupLocation.CenterOwner;
            if (owner != null) Owner = owner;
            Width = 580;
            Height = 500;

            Border card = new Border();
            card.Background = Ui.CardBg;
            card.BorderBrush = Ui.CardBorder;
            card.BorderThickness = new Thickness(1);
            card.CornerRadius = new CornerRadius(10);
            card.Padding = new Thickness(0);

            Grid root = new Grid();
            root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            root.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });

            Grid header = new Grid();
            header.Margin = new Thickness(22, 16, 22, 6);
            header.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            header.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            header.Children.Add(Ui.Label(Strings.T("检查更新"), 20, Ui.Text, FontWeights.Bold));
            Button close = Ui.IconButton("✕", false);
            close.Width = 30;
            close.Height = 28;
            close.Click += delegate { Close(); };
            Grid.SetColumn(close, 1);
            header.Children.Add(close);
            header.MouseLeftButtonDown += delegate { try { DragMove(); } catch { } };
            Grid.SetRow(header, 0);
            root.Children.Add(header);

            Grid body = new Grid();
            Grid.SetRow(body, 1);
            root.Children.Add(body);

            // ---------------- checking state ----------------
            _checkPanel = new Grid();
            StackPanel checkStack = new StackPanel();
            checkStack.VerticalAlignment = VerticalAlignment.Center;
            checkStack.HorizontalAlignment = HorizontalAlignment.Center;

            Grid mediaHost = new Grid();
            mediaHost.Width = MediaSide;
            mediaHost.Height = MediaSide;

            _media = new MediaElement();
            _media.Width = MediaSide;
            _media.Height = MediaSide;
            _media.Stretch = Stretch.Uniform;
            _media.LoadedBehavior = MediaState.Manual;
            _media.UnloadedBehavior = MediaState.Manual;
            _media.ScrubbingEnabled = true;
            // Never any sound.
            _media.IsMuted = true;
            _media.Volume = 0;
            _media.MediaOpened += delegate { TryPlay(); };
            _media.MediaEnded += delegate { HoldLastFrame(); };
            _media.MediaFailed += delegate { ShowFallback(); };
            mediaHost.Children.Add(_media);

            _fallback = new Border();
            _fallback.Background = Ui.PanelBg;
            _fallback.CornerRadius = new CornerRadius(10);
            _fallback.Visibility = Visibility.Collapsed;
            StackPanel fallbackText = new StackPanel();
            fallbackText.VerticalAlignment = VerticalAlignment.Center;
            fallbackText.HorizontalAlignment = HorizontalAlignment.Center;
            System.Windows.Controls.Image mark = new System.Windows.Controls.Image();
            try
            {
                Assembly asm = Assembly.GetExecutingAssembly();
                using (Stream s = asm.GetManifestResourceStream("OpenStarCloud.Resources.brand.png"))
                {
                    if (s != null)
                    {
                        BitmapImage bmp = new BitmapImage();
                        bmp.BeginInit();
                        bmp.StreamSource = s;
                        bmp.CacheOption = BitmapCacheOption.OnLoad;
                        bmp.EndInit();
                        bmp.Freeze();
                        mark.Source = bmp;
                    }
                }
            }
            catch { }
            mark.Width = 64;
            mark.Height = 64;
            mark.Margin = new Thickness(0, 0, 0, 8);
            fallbackText.Children.Add(mark);
            fallbackText.Children.Add(Ui.Label(Strings.T("正在检查更新…"), 12, Ui.Muted, FontWeights.Normal));
            _fallback.Child = fallbackText;
            mediaHost.Children.Add(_fallback);

            checkStack.Children.Add(mediaHost);
            TextBlock caption = Ui.Label(Strings.T("正在检查更新…"), 14, Ui.Text, FontWeights.SemiBold);
            caption.HorizontalAlignment = HorizontalAlignment.Center;
            caption.Margin = new Thickness(0, 10, 0, 0);
            checkStack.Children.Add(caption);
            _checkPanel.Children.Add(checkStack);
            body.Children.Add(_checkPanel);

            // ---------------- result state ----------------
            _resultPanel = new StackPanel();
            _resultPanel.Margin = new Thickness(24, 2, 24, 10);
            _resultPanel.Visibility = Visibility.Collapsed;

            _status = Ui.Label(Strings.T("正在检查更新…"), 12, Ui.Muted, FontWeights.Normal);
            _resultPanel.Children.Add(_status);

            _versionLine = Ui.Label("", 24, Ui.Text, FontWeights.Bold);
            _versionLine.Margin = new Thickness(0, 6, 0, 0);
            _resultPanel.Children.Add(_versionLine);

            _meta = Ui.Wrap("", 11.5, Ui.Muted);
            _meta.Margin = new Thickness(0, 10, 0, 0);
            _resultPanel.Children.Add(_meta);

            TextBlock notesTitle = Ui.Label(Strings.T("更新说明"), 13, Ui.Text, FontWeights.SemiBold);
            notesTitle.Margin = new Thickness(0, 16, 0, 8);
            _resultPanel.Children.Add(notesTitle);

            _notesPanel = new StackPanel();
            _noteScroll = new ScrollViewer();
            _noteScroll.Height = 170;
            _noteScroll.Padding = new Thickness(8, 6, 4, 6);
            _noteScroll.VerticalScrollBarVisibility = ScrollBarVisibility.Auto;
            _noteScroll.Content = _notesPanel;
            _notesBox = new Border();
            _notesBox.Background = Ui.InputBg;
            _notesBox.BorderBrush = Ui.CardBorder;
            _notesBox.BorderThickness = new Thickness(1);
            _notesBox.CornerRadius = new CornerRadius(6);
            _notesBox.Child = _noteScroll;
            _resultPanel.Children.Add(_notesBox);

            _progress = Ui.Wrap("", 11, Ui.Muted);
            _progress.Margin = new Thickness(0, 8, 0, 0);
            _progress.Visibility = Visibility.Collapsed;
            _resultPanel.Children.Add(_progress);

            _bar = new ProgressBar();
            _bar.Height = 8;
            _bar.Margin = new Thickness(0, 6, 0, 0);
            _bar.Minimum = 0;
            _bar.Maximum = 100;
            _bar.Foreground = Ui.Accent;
            _bar.Background = Ui.InputBg;
            _bar.Visibility = Visibility.Collapsed;
            _resultPanel.Children.Add(_bar);

            body.Children.Add(_resultPanel);

            // actions (result state only)
            Grid actions = new Grid();
            actions.Margin = new Thickness(24, 0, 24, 2);
            actions.Visibility = Visibility.Collapsed;

            _later = Ui.SecondaryButton(Strings.T("稍后"));
            _later.Width = 120;
            _later.HorizontalAlignment = HorizontalAlignment.Left;
            _later.Click += delegate { Close(); };
            actions.Children.Add(_later);

            StackPanel rightButtons = new StackPanel();
            rightButtons.Orientation = Orientation.Horizontal;
            rightButtons.HorizontalAlignment = HorizontalAlignment.Right;

            _download = Ui.SecondaryButton(Strings.T("下载"));
            _download.Width = 110;
            _download.Margin = new Thickness(0, 0, 8, 0);
            _download.Click += delegate { StartDownload(false); };
            rightButtons.Children.Add(_download);

            _downloadInstall = Ui.PrimaryButton(Strings.T("下载并安装"));
            _downloadInstall.Width = 150;
            _downloadInstall.Click += delegate { StartDownload(true); };
            rightButtons.Children.Add(_downloadInstall);

            actions.Children.Add(rightButtons);

            _actions = actions;
            root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            Grid.SetRow(actions, 2);
            root.Children.Add(actions);

            card.Child = root;
            Content = card;

                        _watchdog = new DispatcherTimer();
            _watchdog.Interval = TimeSpan.FromSeconds(TimeoutSeconds);
            _watchdog.Tick += delegate
            {
                _watchdog.Stop();
                if (_closed) return;
                EventHandler handler = Timeout;
                if (handler != null)
                {
                    try { handler(this, EventArgs.Empty); } catch { }
                }
                try { Close(); }
                catch { }
            };

            Loaded += delegate
            {
                _watchdog.Start();
                string path = EnsureAnimationFile();
                if (path == null)
                {
                    ShowFallback();
                    return;
                }
                try
                {
                    _media.Source = new Uri(path, UriKind.Absolute);
                    TryPlay();
                }
                catch { ShowFallback(); }
            };
            Closed += delegate
            {
                _closed = true;
                try { _watchdog.Stop(); } catch { }
                try { _media.Stop(); } catch { }
                try { _media.Close(); } catch { }
                try { _media.Source = null; } catch { }
                if (_downloader != null && !_verified)
                {
                    try { _downloader.Cancel(); } catch { }
                }
            };
        }

        private Grid _actions;

        /// <summary>Freezes the clip on its final frame (idempotent).</summary>
        public void HoldLastFrame()
        {
            if (_frozen) return;
            _frozen = true;
            try
            {
                Duration duration = _media.NaturalDuration;
                if (duration.HasTimeSpan && duration.TimeSpan > TimeSpan.FromMilliseconds(100))
                {
                    TimeSpan hold = duration.TimeSpan - TimeSpan.FromMilliseconds(60);
                    _media.Position = hold;
                    _media.Play();
                    _media.Pause();
                }
                else
                {
                    _media.Pause();
                }
            }
            catch
            {
                try { _media.Pause(); } catch { }
            }
        }

        /// <summary>Switches this window from the animation to the result view.</summary>
        public void ShowResult(UpdateInfo info)
        {
            if (_closed) return;
            _info = info;
            try { _watchdog.Stop(); } catch { }
            try { _media.Pause(); } catch { }
            _checkPanel.Visibility = Visibility.Collapsed;
            _resultPanel.Visibility = Visibility.Visible;
            if (_actions != null) _actions.Visibility = Visibility.Visible;
            ApplyResult(info);
        }

        private void ApplyResult(UpdateInfo info)
        {
            if (info == null) info = new UpdateInfo();
            if (!info.Ok)
            {
                _status.Text = Strings.T("检查失败");
                _status.Foreground = Ui.Red;
                _versionLine.Text = Strings.T("请稍后再试");
                _versionLine.FontSize = 16;
                _versionLine.Foreground = Ui.Text;
                _meta.Text = info.Message;
                _notesBox.Visibility = Visibility.Visible;
                _notesPanel.Children.Clear();
                _notesPanel.Children.Add(Ui.Wrap(Strings.T("暂无更新说明。"), 12, Ui.Muted));
                _download.IsEnabled = false;
                _downloadInstall.IsEnabled = false;
                return;
            }

            _status.Text = info.IsNewer ? Strings.T("发现新版本") : Strings.T("已完成检查");
            _status.Foreground = info.IsNewer ? Ui.Green : Ui.Muted;
            if (info.IsNewer)
            {
                _versionLine.Text = "v" + info.Version + "  ←  v" + info.CurrentVersion;
                _versionLine.FontSize = 24;
            }
            else
            {
                _versionLine.Text = "v" + info.CurrentVersion;
                _versionLine.FontSize = 22;
            }
            _versionLine.Foreground = Ui.Text;
            _meta.Text = Strings.T("包大小") + " " + FormatSize(info.Size)
                + "   ·   " + Strings.T("更新源") + " " + (info.Source.Length > 0 ? info.Source : "-");

            _notesPanel.Children.Clear();
            if (info.Notes != null && info.Notes.Length > 0)
            {
                for (int i = 0; i < info.Notes.Length; i++)
                {
                    TextBlock note = Ui.Wrap("· " + info.Notes[i], 12, Ui.Text);
                    note.Margin = new Thickness(0, 2, 0, 2);
                    _notesPanel.Children.Add(note);
                }
            }
            else
            {
                _notesPanel.Children.Add(Ui.Wrap(Strings.T("暂无更新说明。"), 12, Ui.Muted));
            }

            _download.IsEnabled = info.IsNewer;
            _downloadInstall.IsEnabled = info.IsNewer;
        }

        private void StartDownload(bool install)
        {
            if (_info == null || !_info.IsNewer) return;
            if (_verified)
            {
                if (install) InstallNow();
                return;
            }
            if (_downloader != null) return;

            _download.IsEnabled = false;
            _downloadInstall.IsEnabled = false;
            _progress.Visibility = Visibility.Visible;
            _bar.Visibility = Visibility.Visible;
            _progress.Foreground = Ui.Muted;
            _progress.Text = Strings.T("正在下载…");

            _downloader = new UpdateDownloader();
            _downloader.Progress = delegate(long received, long total)
            {
                Dispatcher.BeginInvoke(new Action(delegate
                {
                    if (total > 0) _bar.Value = Math.Min(100.0, received * 100.0 / total);
                    _progress.Text = Strings.T("正在下载…") + " " + FormatSize(received)
                        + (total > 0 ? " / " + FormatSize(total) : "");
                }));
            };
            _downloader.Completed = delegate(bool ok, string path, string error)
            {
                Dispatcher.BeginInvoke(new Action(delegate { OnDownloaded(ok, path, error, install); }));
            };
            _downloader.Start(_info.DownloadUrl, AppPaths.UpdatesDir, _info.Version, _info.Size, _info.Sha256);
        }

        private void OnDownloaded(bool ok, string path, string error, bool install)
        {
            _downloader = null;
            if (!ok)
            {
                _progress.Foreground = Ui.Red;
                _progress.Text = Strings.T("下载失败：") + error;
                _download.IsEnabled = true;
                _downloadInstall.IsEnabled = true;
                return;
            }

            _verified = true;
            _downloadedPath = path;
            _bar.Value = 100;
            if (install)
            {
                InstallNow();
                return;
            }

            _progress.Foreground = Ui.Green;
            _progress.Text = Strings.T("已下载到：") + path;
            _download.IsEnabled = true;
            _downloadInstall.IsEnabled = true;
            try { Process.Start("explorer.exe", "/select,\"" + path + "\""); }
            catch { }
        }

        private void InstallNow()
        {
            if (_installing || !_verified) return;
            _installing = true;
            _progress.Visibility = Visibility.Visible;
            _bar.Visibility = Visibility.Collapsed;
            _progress.Foreground = Ui.Accent;
            _progress.Text = Strings.T("正在安装更新…");
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo(_downloadedPath, "/SILENT /CLOSEAPPLICATIONS");
                psi.UseShellExecute = false;
                psi.WorkingDirectory = Path.GetDirectoryName(_downloadedPath);
                Process.Start(psi);
                Logger.Info("启动更新安装器：" + _downloadedPath);
                DispatcherTimer timer = new DispatcherTimer();
                timer.Interval = TimeSpan.FromMilliseconds(900);
                timer.Tick += delegate
                {
                    timer.Stop();
                    Application.Current.Shutdown();
                };
                timer.Start();
            }
            catch (Exception ex)
            {
                _progress.Foreground = Ui.Red;
                _progress.Text = Strings.T("启动安装程序失败：") + ex.Message;
                _installing = false;
            }
        }

        private void TryPlay()
        {
            if (_closed || _frozen) return;
            try
            {
                _media.Volume = 0;
                _media.IsMuted = true;
                _media.Play();
            }
            catch { }
        }

        private void ShowFallback()
        {
            try
            {
                _media.Visibility = Visibility.Collapsed;
                _fallback.Visibility = Visibility.Visible;
            }
            catch { }
        }

        /// <summary>The animation ships as an embedded resource; MediaElement needs a file URI.</summary>
        private static string EnsureAnimationFile()
        {
            string path = Path.Combine(Path.GetTempPath(), "openstarcloud-update-anim.mp4");
            try
            {
                Assembly asm = Assembly.GetExecutingAssembly();
                using (Stream s = asm.GetManifestResourceStream(AnimationResource))
                {
                    if (s == null) return File.Exists(path) ? path : null;
                    bool sameSize = false;
                    try { sameSize = File.Exists(path) && new FileInfo(path).Length == s.Length; }
                    catch { }
                    if (!sameSize)
                    {
                        using (FileStream fs = new FileStream(path, FileMode.Create, FileAccess.Write, FileShare.Read))
                        {
                            byte[] buffer = new byte[81920];
                            int read;
                            while ((read = s.Read(buffer, 0, buffer.Length)) > 0) fs.Write(buffer, 0, read);
                        }
                    }
                    return path;
                }
            }
            catch
            {
                try { return File.Exists(path) ? path : null; }
                catch { return null; }
            }
        }

        private static string FormatSize(long bytes)
        {
            if (bytes <= 0) return "0 MB";
            if (bytes >= 1024L * 1024L) return (bytes / 1024.0 / 1024.0).ToString("0.0") + " MB";
            if (bytes >= 1024L) return (bytes / 1024.0).ToString("0.0") + " KB";
            return bytes + " B";
        }
    }
}
