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
    /// <summary>Custom update dialog (no system MessageBox).</summary>
    internal sealed class UpdateDialog : Window
    {
        private readonly UpdateInfo _info;
        private readonly bool _autoDownloadOnly;
        private readonly string _captureOnVerified;
        private UpdateDownloader _downloader;
        private ProgressBar _bar;
        private TextBlock _status;
        private TextBlock _pathText;
        private Button _install;
        private Button _only;
        private Button _cancel;
        private Button _close;
        private bool _verified;
        private bool _installing;
        private string _downloadedPath = "";

        public bool Verified { get { return _verified; } }
        public string DownloadedPath { get { return _downloadedPath; } }

        public UpdateDialog(Window owner, UpdateInfo info, bool autoDownloadOnly, string captureOnVerified)
        {
            _info = info;
            _autoDownloadOnly = autoDownloadOnly;
            _captureOnVerified = captureOnVerified;
            Owner = owner;
            Title = "发现新版本";
            Width = 720;
            SizeToContent = SizeToContent.Height;
            WindowStyle = WindowStyle.None;
            ResizeMode = ResizeMode.NoResize;
            WindowStartupLocation = WindowStartupLocation.CenterOwner;
            Background = Ui.BgGradient;
            Foreground = Ui.Text;
            FontFamily = Ui.Font;
            try { Icon = Ui.LoadIconSource("OpenStarCloud.Resources.app.ico"); } catch { }
            Build();
            Closing += delegate
            {
                if (_downloader != null && !_verified) _downloader.Cancel();
            };
            Loaded += delegate
            {
                if (_autoDownloadOnly) Dispatcher.BeginInvoke(new Action(delegate { StartDownload(false); }));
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
            root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });

            Grid header = new Grid();
            header.Margin = new Thickness(22, 16, 22, 8);
            header.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            header.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            TextBlock title = Ui.Label("发现新版本", 20, Ui.Text, FontWeights.Bold);
            header.Children.Add(title);
            Button x = Ui.IconButton("✕", false);
            x.Width = 30;
            x.Height = 28;
            x.Click += delegate { Close(); };
            Grid.SetColumn(x, 1);
            header.Children.Add(x);
            header.MouseLeftButtonDown += delegate { try { DragMove(); } catch { } };
            Grid.SetRow(header, 0);
            root.Children.Add(header);

            StackPanel body = new StackPanel();
            body.Margin = new Thickness(24, 2, 24, 8);

            StackPanel versionRow = new StackPanel();
            versionRow.Orientation = Orientation.Horizontal;
            versionRow.Children.Add(Ui.Label("当前 ", 13, Ui.Muted, FontWeights.Normal));
            versionRow.Children.Add(Ui.Label("v" + _info.CurrentVersion, 14, Ui.Text, FontWeights.SemiBold));
            versionRow.Children.Add(Ui.Label("  →  最新 ", 13, Ui.Muted, FontWeights.Normal));
            versionRow.Children.Add(Ui.Label("v" + _info.Version, 16, Ui.Accent, FontWeights.Bold));
            body.Children.Add(versionRow);

            TextBlock meta = Ui.Wrap("安装包 " + FormatSize(_info.Size) + " · SHA256 校验 · 来源 " + _info.Source, 11.5, Ui.Muted);
            meta.Margin = new Thickness(0, 7, 0, 10);
            body.Children.Add(meta);

            TextBlock notesTitle = Ui.Label("更新说明", 13, Ui.Text, FontWeights.SemiBold);
            notesTitle.Margin = new Thickness(0, 2, 0, 6);
            body.Children.Add(notesTitle);

            StackPanel notes = new StackPanel();
            if (_info.Notes == null || _info.Notes.Length == 0)
            {
                notes.Children.Add(Ui.Wrap("暂无更新说明。", 12, Ui.Muted));
            }
            else
            {
                for (int i = 0; i < _info.Notes.Length; i++)
                {
                    TextBlock n = Ui.Wrap("· " + _info.Notes[i], 12.5, Ui.Text);
                    n.Margin = new Thickness(0, 2, 0, 2);
                    notes.Children.Add(n);
                }
            }
            ScrollViewer noteScroll = new ScrollViewer();
            noteScroll.MaxHeight = 220;
            noteScroll.VerticalScrollBarVisibility = ScrollBarVisibility.Auto;
            noteScroll.Content = notes;
            body.Children.Add(noteScroll);

            _status = Ui.Wrap("", 11.5, Ui.Muted);
            _status.Margin = new Thickness(0, 10, 0, 0);
            body.Children.Add(_status);

            _bar = new ProgressBar();
            _bar.Height = 8;
            _bar.Margin = new Thickness(0, 8, 0, 4);
            _bar.Minimum = 0;
            _bar.Maximum = 100;
            _bar.Visibility = Visibility.Collapsed;
            _bar.Foreground = Ui.Accent;
            _bar.Background = Ui.InputBg;
            body.Children.Add(_bar);

            _pathText = Ui.Wrap("", 10.5, Ui.Dim);
            _pathText.Margin = new Thickness(0, 4, 0, 0);
            body.Children.Add(_pathText);

            Grid.SetRow(body, 1);
            root.Children.Add(body);

            StackPanel actions = new StackPanel();
            actions.Orientation = Orientation.Horizontal;
            actions.HorizontalAlignment = HorizontalAlignment.Right;
            actions.Margin = new Thickness(24, 8, 24, 18);

            _close = Ui.SecondaryButton("关闭");
            _close.Width = 82;
            _close.Visibility = Visibility.Collapsed;
            _close.Click += delegate { Close(); };
            actions.Children.Add(_close);

            _cancel = Ui.SecondaryButton("取消");
            _cancel.Width = 82;
            _cancel.Margin = new Thickness(8, 0, 0, 0);
            _cancel.Click += delegate
            {
                if (_downloader != null && !_verified) _downloader.Cancel();
                else Close();
            };
            actions.Children.Add(_cancel);

            _only = Ui.SecondaryButton("仅下载");
            _only.Width = 140;
            _only.Margin = new Thickness(8, 0, 0, 0);
            _only.Click += delegate { StartDownload(false); };
            actions.Children.Add(_only);

            _install = Ui.PrimaryButton("下载并安装");
            _install.Width = 180;
            _install.Margin = new Thickness(8, 0, 0, 0);
            _install.Click += delegate { StartDownload(true); };
            actions.Children.Add(_install);

            Grid.SetRow(actions, 2);
            root.Children.Add(actions);

            outer.Child = root;
            Content = outer;
            Strings.Apply(this);
        }

        public void StartDownload(bool install)
        {
            if (_verified)
            {
                if (install) InstallNow();
                return;
            }
            if (_downloader != null) return;
            _install.IsEnabled = false;
            _only.IsEnabled = false;
            _cancel.Content = "取消下载";
            _bar.Visibility = Visibility.Visible;
            _status.Foreground = Ui.Muted;
            _status.Text = "正在下载安装包…";
            Strings.Apply(this);
            _downloader = new UpdateDownloader();
            _downloader.Progress = delegate(long received, long total)
            {
                Dispatcher.BeginInvoke(new Action(delegate
                {
                    if (total > 0)
                    {
                        _bar.Value = Math.Min(100.0, received * 100.0 / total);
                        _status.Text = "正在下载 " + FormatSize(received) + " / " + FormatSize(total);
                    }
                    else
                    {
                        _status.Text = "正在下载 " + FormatSize(received);
                    }
                    Strings.Apply(this);
                }));
            };
            _downloader.Completed = delegate(bool ok, string path, string error)
            {
                Dispatcher.BeginInvoke(new Action(delegate { OnDownloadCompleted(ok, path, error); }));
            };
            _downloader.Start(_info.DownloadUrl, AppPaths.UpdatesDir, _info.Version, _info.Size, _info.Sha256);
        }

        private void OnDownloadCompleted(bool ok, string path, string error)
        {
            _downloader = null;
            _cancel.Content = "关闭";
            if (!ok)
            {
                _status.Foreground = Ui.Red;
                _status.Text = "下载失败：" + error;
                _install.IsEnabled = true;
                _only.IsEnabled = true;
                Strings.Apply(this);
                return;
            }
            _verified = true;
            _downloadedPath = path;
            _bar.Value = 100;
            _status.Foreground = Ui.Green;
            _status.Text = "下载完成，SHA256 校验通过。";
            _pathText.Text = "已保存：" + path;
            _bar.Visibility = Visibility.Visible;
            _install.Visibility = Visibility.Collapsed;
            _only.Visibility = Visibility.Collapsed;
            _close.Visibility = Visibility.Visible;
            _cancel.Visibility = Visibility.Collapsed;
            Strings.Apply(this);

            if (!string.IsNullOrEmpty(_captureOnVerified))
            {
                Dispatcher.BeginInvoke(new Action(delegate
                {
                    CaptureToFile(_captureOnVerified);
                    DispatcherTimer closeTimer = new DispatcherTimer();
                    closeTimer.Interval = TimeSpan.FromSeconds(1);
                    closeTimer.Tick += delegate { closeTimer.Stop(); Close(); };
                    closeTimer.Start();
                }));
            }
        }

        private void InstallNow()
        {
            if (_installing || !_verified) return;
            _installing = true;
            _close.Visibility = Visibility.Collapsed;
            _cancel.Visibility = Visibility.Collapsed;
            _bar.Visibility = Visibility.Collapsed;
            _status.Foreground = Ui.Accent;
            _status.Text = "正在启动安装程序，应用即将退出…";
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo(_downloadedPath, "/SILENT /CLOSEAPPLICATIONS");
                psi.UseShellExecute = false;
                psi.WorkingDirectory = Path.GetDirectoryName(_downloadedPath);
                Process.Start(psi);
                Logger.Info("启动更新安装器：" + _downloadedPath);
                DispatcherTimer t = new DispatcherTimer();
                t.Interval = TimeSpan.FromMilliseconds(900);
                t.Tick += delegate
                {
                    t.Stop();
                    Application.Current.Shutdown();
                };
                t.Start();
            }
            catch (Exception ex)
            {
                _status.Foreground = Ui.Red;
                _status.Text = "启动安装程序失败：" + ex.Message;
                _installing = false;
                Strings.Apply(this);
            }
        }

        public void CaptureToFile(string path)
        {
            try
            {
                UpdateLayout();
                int w = (int)Math.Max(1, ActualWidth);
                int h = (int)Math.Max(1, ActualHeight);
                RenderTargetBitmap bmp = new RenderTargetBitmap(w, h, 96, 96, PixelFormats.Pbgra32);
                bmp.Render(this);
                PngBitmapEncoder enc = new PngBitmapEncoder();
                enc.Frames.Add(BitmapFrame.Create(bmp));
                string dir = Path.GetDirectoryName(path);
                if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
                using (FileStream fs = File.Create(path)) enc.Save(fs);
                Logger.Info("更新窗口截图已保存：" + path);
            }
            catch (Exception ex)
            {
                Logger.Warn("更新窗口截图失败：" + ex.Message);
            }
        }

        private static string FormatSize(long bytes)
        {
            if (bytes <= 0) return "大小未知";
            if (bytes >= 1024L * 1024L) return (bytes / 1024.0 / 1024.0).ToString("0.0") + " MiB";
            if (bytes >= 1024L) return (bytes / 1024.0).ToString("0.0") + " KiB";
            return bytes + " B";
        }
    }
}
