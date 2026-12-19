using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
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
        private TextBox _notes;
        private Label _progress;
        private UiButton _download;
        private UiButton _downloadInstall;
        private UiButton _later;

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

            Label notesTitle = new Label();
            notesTitle.Text = Strings.T("update.notes");
            notesTitle.AutoSize = true;
            notesTitle.Font = Theme.F9B;
            notesTitle.ForeColor = Theme.Text;
            notesTitle.BackColor = Theme.Window;
            notesTitle.Location = new Point(24, 176);
            Controls.Add(notesTitle);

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

            if (_preset != null) Apply(_preset);
            else Load += delegate { StartCheck(); };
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
