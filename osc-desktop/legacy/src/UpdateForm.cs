using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace OpenStarCloud.Legacy
{
    /// <summary>Custom update window: version, notes, size and three actions.</summary>
    internal sealed class UpdateForm : DarkDialog
    {
        private readonly UpdateInfo _preset;
        private UpdateInfo _info;

        private Label _status;
        private Label _versionLine;
        private Label _metaLine;
        private Label _notesTitle;
        private TextBox _notes;
        private Label _progress;
        private UiButton _download;
        private UiButton _downloadInstall;
        private UiButton _later;

        // 检查中的动画（GIF；Win2000 也能解码，.NET 2.0 GDI+ 逐帧播放，无声音）。
        private PictureBox _anim;
        private Label _animStatus;
        private List<byte[]> _animFrames;
        private UpdateInfo _pendingInfo;
        private int _animBaseFrame;
        private int _animBaseTick;
        private int _animFrameMs = 100;
        private Bitmap _animCurrent;
        private System.Windows.Forms.Timer _animTimer;
        private int _animFrame;
        private bool _checkingUi;

        public UpdateForm(UpdateInfo info)
        {
            _preset = info;
            Text = Strings.T("update.title");
            ClientSize = new Size(580, 500);
            HeaderTitle.Text = Strings.T("update.title");

            _status = new Label();
            _status.AutoSize = false;
            _status.Font = Theme.F9;
            _status.ForeColor = Theme.Muted;
            _status.BackColor = Theme.Window;
            _status.SetBounds(24, 62, 530, 22);
            _status.Text = Strings.T("update.checking");
            Controls.Add(_status);

            _versionLine = new Label();
            _versionLine.AutoSize = true;
            _versionLine.Font = Theme.F18B;
            _versionLine.ForeColor = Theme.Text;
            _versionLine.BackColor = Theme.Window;
            _versionLine.Location = new Point(24, 94);
            Controls.Add(_versionLine);

            _metaLine = new Label();
            _metaLine.AutoSize = true;
            _metaLine.Font = Theme.F9;
            _metaLine.ForeColor = Theme.Muted;
            _metaLine.BackColor = Theme.Window;
            _metaLine.Location = new Point(26, 138);
            Controls.Add(_metaLine);

            _notesTitle = new Label();
            _notesTitle.Text = Strings.T("update.notes");
            _notesTitle.AutoSize = true;
            _notesTitle.Font = Theme.F9B;
            _notesTitle.ForeColor = Theme.Text;
            _notesTitle.BackColor = Theme.Window;
            _notesTitle.Location = new Point(24, 176);
            Controls.Add(_notesTitle);

            _notes = new TextBox();
            _notes.Multiline = true;
            _notes.ReadOnly = true;
            _notes.TabStop = false;
            _notes.HideSelection = true;
            _notes.ScrollBars = ScrollBars.Vertical;
            _notes.BorderStyle = BorderStyle.None;
            _notes.BackColor = Theme.Card;
            _notes.ForeColor = Theme.Text;
            _notes.Font = Theme.F9;
            _notes.SetBounds(24, 200, 532, 190);
            Controls.Add(_notes);

            _progress = new Label();
            _progress.AutoSize = false;
            _progress.Font = Theme.F8;
            _progress.ForeColor = Theme.Muted;
            _progress.BackColor = Theme.Window;
            _progress.SetBounds(24, 400, 532, 20);
            Controls.Add(_progress);

            _later = AddButton(Strings.T("update.later"), 24, 438, 120, 34, false);
            _later.Click += delegate
            {
                DialogResult = DialogResult.Cancel;
                Close();
            };

            _download = AddButton(Strings.T("update.download"), 330, 438, 110, 34, false);
            _download.Click += delegate { StartDownload(false); };

            _downloadInstall = AddButton(Strings.T("update.downloadInstall"), 446, 438, 110, 34, true);
            _downloadInstall.Click += delegate { StartDownload(true); };

            _download.Enabled = false;
            _downloadInstall.Enabled = false;

            _anim = new PictureBox();
            _anim.SizeMode = PictureBoxSizeMode.Zoom;
            _anim.BackColor = Theme.Window;
            _anim.SetBounds((580 - 288) / 2, 76, 288, 288);
            _anim.Visible = false;
            Controls.Add(_anim);

            _animStatus = new Label();
            _animStatus.AutoSize = false;
            _animStatus.Font = Theme.F9;
            _animStatus.ForeColor = Theme.Muted;
            _animStatus.BackColor = Theme.Window;
            _animStatus.TextAlign = ContentAlignment.MiddleCenter;
            _animStatus.Text = Strings.T("update.checking");
            _animStatus.SetBounds(24, 372, 532, 22);
            _animStatus.Visible = false;
            Controls.Add(_animStatus);

            FormClosed += delegate
            {
                StopAnimation();
                try { if (_animCurrent != null) { _animCurrent.Dispose(); _animCurrent = null; } } catch { }
            };

            if (_preset != null) Apply(_preset);
            else
            {
                SetCheckingState();
Load += delegate
                {
                    StartAnimation();
                    // 测试钩子：只展示检查中动画、不真正发起网络检查（截图/回归用）。
                    if (string.Equals(Environment.GetEnvironmentVariable("OSC_UPDATE_HOLD_ANIM"), "1",
                        StringComparison.Ordinal)) return;
                    StartCheck();
                };
            }
        }

        private void SetCheckingState()
        {
            _checkingUi = true;
            _status.Visible = false;
            _versionLine.Visible = false;
            _metaLine.Visible = false;
            _notesTitle.Visible = false;
            _notes.Visible = false;
            _progress.Visible = false;
            _download.Visible = false;
            _downloadInstall.Visible = false;
            _later.Visible = false;
            _anim.Visible = true;
            _animStatus.Visible = true;
        }

        private void SetResultState()
        {
            if (!_checkingUi) return;
            _checkingUi = false;
            StopAnimation();
            _anim.Visible = false;
            _animStatus.Visible = false;
            _status.Visible = true;
            _versionLine.Visible = true;
            _metaLine.Visible = true;
            _notesTitle.Visible = true;
            _notes.Visible = true;
            _progress.Visible = true;
            _download.Visible = true;
            _downloadInstall.Visible = true;
            _later.Visible = true;
        }

        private void StartAnimation()
        {
            try
            {
                _animFrames = LoadFrames();
                if (_animFrames == null || _animFrames.Count == 0) { HideAnimation(); return; }
                _animFrame = 0;
                _animBaseFrame = 0;
                _animBaseTick = Environment.TickCount;
                _animFrameMs = 100;
                ShowFrame(0);
                _animTimer = new System.Windows.Forms.Timer();
                _animTimer.Interval = 16;
                _animTimer.Tick += delegate { AdvanceAnimation(); };
                _animTimer.Start();
            }
            catch
            {
                HideAnimation();
            }
        }

        /// <summary>帧序列（JPEG）打包资源：OSCUF1\n + 帧数 + [长度 + JPEG]*N。</summary>
        private static List<byte[]> LoadFrames()
        {
            Assembly asm = Assembly.GetExecutingAssembly();
            using (Stream stream = asm.GetManifestResourceStream("OpenStarCloud.Legacy.update-frames.bin"))
            {
                if (stream == null) return null;
                List<byte> all = new List<byte>(1 << 20);
                byte[] buffer = new byte[16384];
                int read;
                while ((read = stream.Read(buffer, 0, buffer.Length)) > 0)
                {
                    for (int i = 0; i < read; i++) all.Add(buffer[i]);
                }
                byte[] data = all.ToArray();
                if (data.Length < 12) return null;
                if (data[0] != (byte)'O' || data[1] != (byte)'S' || data[2] != (byte)'C' || data[3] != (byte)'U')
                    return null;
                int count = BitConverter.ToInt32(data, 7);
                if (count <= 0 || count > 2000) return null;
                int offset = 11;
                List<byte[]> frames = new List<byte[]>(count);
                for (int i = 0; i < count; i++)
                {
                    if (offset + 4 > data.Length) break;
                    int length = BitConverter.ToInt32(data, offset);
                    offset += 4;
                    if (length <= 0 || offset + length > data.Length) break;
                    byte[] frame = new byte[length];
                    Array.Copy(data, offset, frame, 0, length);
                    offset += length;
                    frames.Add(frame);
                }
                return frames;
            }
        }

        private void ShowFrame(int index)
        {
            if (_animFrames == null || index < 0 || index >= _animFrames.Count) return;
            if (_anim == null) return;
            try
            {
                Bitmap next;
                using (MemoryStream ms = new MemoryStream(_animFrames[index]))
                using (Image decoded = Image.FromStream(ms))
                {
                    // 复制到内存位图，彻底摆脱流生命周期（否则 GDI+ 会报“一般性错误”）。
                    next = new Bitmap(decoded);
                }
                Bitmap previous = _animCurrent;
                _animCurrent = next;
                _anim.Image = _animCurrent;
                _anim.Invalidate();
                if (previous != null)
                {
                    try { previous.Dispose(); } catch { }
                }
            }
            catch
            {
                HideAnimation();
            }
        }

        private void AdvanceAnimation()
        {
            try
            {
                if (_animFrames == null) return;
                // 按墙钟推进（Timer 精度不佳也不影响速度）：加速时每帧 25ms，仍逐帧播完。
                int target = _animBaseFrame + (Environment.TickCount - _animBaseTick) / _animFrameMs;
                int last = _animFrames.Count - 1;
                if (target > last) target = last;
                if (target != _animFrame)
                {
                    _animFrame = target;
                    ShowFrame(_animFrame);
                }
                if (_animFrame >= last)
                {
                    if (_pendingInfo != null)
                    {
                        UpdateInfo pending = _pendingInfo;
                        _pendingInfo = null;
                        ApplyNow(pending);   // 动画播完，就地切结果
                    }
                    else
                    {
                        StopAnimation();   // 没有结果就先定格最后一帧，等结果到了直接切
                    }
                }
            }
            catch
            {
                StopAnimation();
            }
        }

        private void HideAnimation()
        {
            StopAnimation();
            try { if (_anim != null) _anim.Visible = false; } catch { }
            try { if (_animStatus != null) _animStatus.Visible = false; } catch { }
            try { _animFrames = null; } catch { }
        }

        private void StopAnimation()
        {
            try { if (_animTimer != null) { _animTimer.Stop(); _animTimer.Dispose(); } } catch { }
            _animTimer = null;
        }

        private void StartCheck()
        {
            UpdateChecker.CheckAsync(delegate(object sender, UpdateEventArgs e)
            {
                if (IsDisposed) return;
                try { BeginInvoke(new EventHandler(delegate { Apply(e.Info); })); }
                catch { }
            });
        }

        private void Apply(UpdateInfo info)
        {
            // 过场动画规则：必须完整播完一遍；结果先到就加速播完，播完再切结果界面。
            if (_checkingUi && _animTimer != null && _pendingInfo == null)
            {
                _pendingInfo = info;
                _animFrameMs = 25;          // 约 4 倍速播完剩余帧（从当前帧起仍逐帧播放）
                _animBaseFrame = _animFrame;
                _animBaseTick = Environment.TickCount;
                return;
            }
            ApplyNow(info);
        }

        private void ApplyNow(UpdateInfo info)
        {
            _pendingInfo = null;
            SetResultState();
            _info = info;
            if (!info.Ok)
            {
                _status.Text = Strings.T("update.failedShort");
                _status.ForeColor = Theme.Red;
                _versionLine.Text = Strings.T("update.retryHint");
                _versionLine.Font = Theme.F12B;
                _metaLine.Text = info.Message;
                _notes.Text = "";
                _download.Enabled = false;
                _downloadInstall.Enabled = false;
                return;
            }

            _status.Text = info.IsNewer ? Strings.T("update.found") : Strings.T("update.checked");
            _status.ForeColor = info.IsNewer ? Theme.Green : Theme.Muted;
            _versionLine.Text = "v" + info.Version + "  ←  v" + info.CurrentVersion;
            _metaLine.Text = Strings.T("update.size") + " " + UiText.FormatSize(info.Size)
                + "   ·   " + Strings.T("update.source") + " " + info.Source;
            _notes.Text = info.NotesText;
            _notes.Select(0, 0);

            bool newer = info.IsNewer;
            _download.Enabled = newer;
            _downloadInstall.Enabled = newer;
            if (!newer)
            {
                _versionLine.Text = "v" + info.CurrentVersion;
                _versionLine.Font = Theme.F14B;
            }
        }

        private void StartDownload(bool install)
        {
            if (_info == null || !_info.IsNewer) return;
            _download.Enabled = false;
            _downloadInstall.Enabled = false;
            _later.Enabled = false;
            _progress.Text = Strings.T("update.downloading");

            UpdateInfo info = _info;
            Thread thread = new Thread(delegate()
            {
                for (int attempt = 0; attempt < 2; attempt++)
                {
                    string path = Path.Combine(Path.GetTempPath(),
                        "OpenStarCloud-Legacy-" + info.Version + ".exe");
                    if (File.Exists(path))
                    {
                        try { File.Delete(path); }
                        catch { }
                    }

                    bool ok = Http.Download(info.Url, path, delegate(long done, long total)
                    {
                        ReportProgress(done, total);
                    });
                    if (!ok)
                    {
                        Fail(Strings.T("update.downloadFailed") + Http.LastError);
                        return;
                    }

                    string sha = Sha256File(path);
                    if (info.Sha256.Length > 0 && !string.Equals(sha, info.Sha256, StringComparison.OrdinalIgnoreCase))
                    {
                        try { File.Delete(path); }
                        catch { }
                        if (attempt == 0)
                        {
                            ReportText(Strings.T("update.verifyRetry"));
                            continue;
                        }
                        Fail(Strings.T("update.verifyFailed"));
                        return;
                    }

                    if (install)
                    {
                        Install(path);
                    }
                    else
                    {
                        ReportText(Strings.T("update.downloaded") + path);
                        try { Process.Start("explorer.exe", "/select,\"" + path + "\""); }
                        catch { }
                        EnableLater();
                    }
                    return;
                }
            });
            thread.IsBackground = true;
            thread.Name = "osc-legacy-update-download";
            thread.Start();
        }

        private void Install(string path)
        {
            ReportText(Strings.T("update.installing"));
            string lang = Strings.IsChinese ? "zh" : "en";
            string args = "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /LANG=" + lang;
            string command = "ping -n 3 127.0.0.1 >nul & \"" + path + "\" " + args;

            try
            {
                ProcessStartInfo psi = new ProcessStartInfo("cmd.exe");
                psi.Arguments = "/c " + command;
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                psi.WindowStyle = ProcessWindowStyle.Hidden;
                Process.Start(psi);
            }
            catch (Exception ex)
            {
                Fail(Strings.T("update.installFailed") + ex.Message);
                return;
            }

            try
            {
                BeginInvoke(new EventHandler(delegate
                {
                    Application.Exit();
                }));
            }
            catch { }
        }

        private void ReportProgress(long done, long total)
        {
            if (IsDisposed) return;
            string text = Strings.T("update.downloading");
            if (total > 0)
            {
                int percent = (int)(done * 100 / total);
                text += " " + percent + "%   " + UiText.FormatSize(done) + " / " + UiText.FormatSize(total);
            }
            ReportText(text);
        }

        private void ReportText(string text)
        {
            if (IsDisposed) return;
            try
            {
                BeginInvoke(new EventHandler(delegate { _progress.Text = text; }));
            }
            catch { }
        }

        private void Fail(string message)
        {
            if (IsDisposed) return;
            try
            {
                BeginInvoke(new EventHandler(delegate
                {
                    _progress.Text = message;
                    _progress.ForeColor = Theme.Red;
                    _download.Enabled = true;
                    _downloadInstall.Enabled = true;
                    _later.Enabled = true;
                }));
            }
            catch { }
        }

        private void EnableLater()
        {
            if (IsDisposed) return;
            try
            {
                BeginInvoke(new EventHandler(delegate
                {
                    _download.Enabled = true;
                    _downloadInstall.Enabled = true;
                    _later.Enabled = true;
                }));
            }
            catch { }
        }

        private static string Sha256File(string path)
        {
            try
            {
                using (FileStream stream = File.OpenRead(path))
                using (SHA256 sha = new SHA256Managed())
                {
                    byte[] hash = sha.ComputeHash(stream);
                    StringBuilder sb = new StringBuilder(hash.Length * 2);
                    for (int i = 0; i < hash.Length; i++) sb.Append(hash[i].ToString("x2"));
                    return sb.ToString();
                }
            }
            catch
            {
                return "";
            }
        }
    }
}
