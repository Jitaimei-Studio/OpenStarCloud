using System;
using System.Diagnostics;
using System.IO;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;

namespace OpenStarCloud
{
    /// <summary>
    /// "Check for updates" result window, aligned with the legacy UpdateForm layout:
    /// status line, big version line, size/source meta, release notes and
    /// Later / Download / Download &amp; install actions. Shown for every manual check
    /// (update found, already current, and failure).
    /// </summary>
    internal sealed class UpdateResultWindow : Window
    {
        private readonly UpdateInfo _info;
        private TextBlock _status;
        private TextBlock _versionLine;
        private TextBlock _meta;
        private TextBlock _notesEmpty;
        private StackPanel _notesPanel;
        private TextBlock _progress;
        private ProgressBar _bar;
        private Button _later;
        private Button _download;
        private Button _downloadInstall;

        private UpdateDownloader _downloader;
        private bool _verified;
        private bool _installing;
        private string _downloadedPath = "";

        public UpdateResultWindow(Window owner, UpdateInfo info)
        {
            _info = info;
            Owner = owner;
            Title = Strings.T("检查更新");
            Width = 580;
            Height = 500;
            WindowStyle = WindowStyle.None;
            ResizeMode = ResizeMode.NoResize;
            WindowStartupLocation = owner == null ? WindowStartupLocation.CenterScreen : WindowStartupLocation.CenterOwner;
            Background = Ui.BgGradient;
            Foreground = Ui.Text;
            FontFamily = Ui.Font;
            try { Icon = Ui.LoadIconSource("OpenStarCloud.Resources.app.ico"); } catch { }
            Build();
            Apply(info);
            Closing += delegate
            {
                if (_downloader != null && !_verified) _downloader.Cancel();
            };
        }

        private void Build()
        {
            Border outer = new Border();
            outer.BorderBrush = Ui.CardBorder;
            outer.BorderThickness = new Thickness(1);
            outer.CornerRadius = new CornerRadius(8);
            outer.Background = Ui.CardBg;

            Grid root = new Grid();
            root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            root.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
            root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });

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

            StackPanel body = new StackPanel();
            body.Margin = new Thickness(24, 2, 24, 6);

            _status = Ui.Label(Strings.T("正在检查更新…"), 12, Ui.Muted, FontWeights.Normal);
            body.Children.Add(_status);

            _versionLine = Ui.Label("", 24, Ui.Text, FontWeights.Bold);
            _versionLine.Margin = new Thickness(0, 6, 0, 0);
            body.Children.Add(_versionLine);

            _meta = Ui.Wrap("", 11.5, Ui.Muted);
            _meta.Margin = new Thickness(0, 10, 0, 0);
            body.Children.Add(_meta);

            TextBlock notesTitle = Ui.Label(Strings.T("更新说明"), 13, Ui.Text, FontWeights.SemiBold);
            notesTitle.Margin = new Thickness(0, 16, 0, 8);
            body.Children.Add(notesTitle);

            _notesPanel = new StackPanel();
            _notesEmpty = Ui.Wrap(Strings.T("暂无更新说明。"), 12, Ui.Muted);
            _notesEmpty.Visibility = Visibility.Collapsed;
            _notesPanel.Children.Add(_notesEmpty);

            ScrollViewer noteScroll = new ScrollViewer();
            noteScroll.Height = 190;
            noteScroll.Padding = new Thickness(8, 6, 4, 6);
            noteScroll.VerticalScrollBarVisibility = ScrollBarVisibility.Auto;
            noteScroll.Content = _notesPanel;

            Border notesBox = new Border();
            notesBox.Background = Ui.InputBg;
            notesBox.BorderBrush = Ui.CardBorder;
            notesBox.BorderThickness = new Thickness(1);
            notesBox.CornerRadius = new CornerRadius(6);
            notesBox.Child = noteScroll;
            body.Children.Add(notesBox);

            _progress = Ui.Wrap("", 11, Ui.Muted);
            _progress.Margin = new Thickness(0, 10, 0, 0);
            _progress.Visibility = Visibility.Collapsed;
            body.Children.Add(_progress);

            _bar = new ProgressBar();
            _bar.Height = 8;
            _bar.Margin = new Thickness(0, 6, 0, 2);
            _bar.Minimum = 0;
            _bar.Maximum = 100;
            _bar.Foreground = Ui.Accent;
            _bar.Background = Ui.InputBg;
            _bar.Visibility = Visibility.Collapsed;
            body.Children.Add(_bar);

            Grid.SetRow(body, 1);
            root.Children.Add(body);

            Grid actions = new Grid();
            actions.Margin = new Thickness(24, 12, 24, 18);

            _later = Ui.SecondaryButton(Strings.T("稍后"));
            _later.Width = 120;
            _later.HorizontalAlignment = HorizontalAlignment.Left;
            _later.Click += delegate { Close(); };
            actions.Children.Add(_later);

            StackPanel right = new StackPanel();
            right.Orientation = Orientation.Horizontal;
            right.HorizontalAlignment = HorizontalAlignment.Right;

            _download = Ui.SecondaryButton(Strings.T("下载"));
            _download.Width = 110;
            _download.Margin = new Thickness(0, 0, 8, 0);
            _download.Click += delegate { StartDownload(false); };
            right.Children.Add(_download);

            _downloadInstall = Ui.PrimaryButton(Strings.T("下载并安装"));
            _downloadInstall.Width = 150;
            _downloadInstall.Click += delegate { StartDownload(true); };
            right.Children.Add(_downloadInstall);

            actions.Children.Add(right);
            Grid.SetRow(actions, 2);
            root.Children.Add(actions);

            outer.Child = root;
            Content = outer;
        }

        private void Apply(UpdateInfo info)
        {
            if (info == null) info = new UpdateInfo();
            _status.Foreground = info.Ok ? (info.IsNewer ? Ui.Green : Ui.Muted) : Ui.Red;

            if (!info.Ok)
            {
                _status.Text = Strings.T("检查失败");
                _versionLine.Text = Strings.T("请稍后再试");
                _versionLine.FontSize = 16;
                _versionLine.Foreground = Ui.Text;
                _meta.Text = info.Message;
                _notesEmpty.Visibility = Visibility.Visible;
                _download.IsEnabled = false;
                _downloadInstall.IsEnabled = false;
                return;
            }

            _status.Text = info.IsNewer ? Strings.T("发现新版本") : Strings.T("已完成检查");
            if (info.IsNewer)
            {
                _versionLine.Text = "v" + info.Version + "  ←  v" + info.CurrentVersion;
                _versionLine.FontSize = 24;
                _versionLine.Foreground = Ui.Text;
            }
            else
            {
                _versionLine.Text = "v" + info.CurrentVersion;
                _versionLine.FontSize = 22;
                _versionLine.Foreground = Ui.Text;
            }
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

        /// <summary>Test hook: render this window to a PNG.</summary>
        public void CaptureToFile(string path)
        {
            try
            {
                UpdateLayout();
                int w = (int)Math.Max(1, ActualWidth);
                int h = (int)Math.Max(1, ActualHeight);
                RenderTargetBitmap bmp = new RenderTargetBitmap(w, h, 96, 96, PixelFormats.Pbgra32);
                bmp.Render(this);
                PngBitmapEncoder encoder = new PngBitmapEncoder();
                encoder.Frames.Add(BitmapFrame.Create(bmp));
                string dir = Path.GetDirectoryName(path);
                if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
                using (FileStream fs = File.Create(path)) encoder.Save(fs);
                Logger.Info("更新结果窗口截图已保存：" + path);
            }
            catch (Exception ex)
            {
                Logger.Warn("更新结果窗口截图失败：" + ex.Message);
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
