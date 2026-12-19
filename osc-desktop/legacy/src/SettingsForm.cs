using System;
using System.Drawing;
using System.IO;
using System.Text;
using System.Windows.Forms;

namespace OpenStarCloud.Legacy
{
    internal sealed class SettingsForm : DarkDialog
    {
        private readonly Settings _settings;
        private readonly bool _legacy;

        private NumericUpDown _numPort;
        private TextBox _txtData;
        private CheckBox _chkAutoStart;
        private ComboBox _cboLanguage;

        public SettingsForm(Settings settings, bool legacy)
        {
            _settings = settings;
            _legacy = legacy;

            Text = Strings.T("settings.title");
            ClientSize = new Size(520, 500);
            HeaderTitle.Text = Strings.T("settings.title");

            AddLabel(Strings.T("settings.port"), 24, 66, Theme.F9, Theme.Text, Theme.Window);
            _numPort = new NumericUpDown();
            _numPort.Minimum = 1;
            _numPort.Maximum = 65535;
            _numPort.Value = settings.Port;
            _numPort.SetBounds(180, 62, 120, 24);
            _numPort.BackColor = Theme.Card;
            _numPort.ForeColor = Theme.Text;
            _numPort.BorderStyle = BorderStyle.FixedSingle;
            Controls.Add(_numPort);

            AddLabel(Strings.T("settings.portHint"), 24, 94, Theme.F8, Theme.Dim, Theme.Window);

            AddLabel(Strings.T("settings.datadir"), 24, 132, Theme.F9, Theme.Text, Theme.Window);
            _txtData = new TextBox();
            _txtData.SetBounds(24, 156, 380, 24);
            _txtData.Text = settings.EffectiveDataDir;
            _txtData.BackColor = Theme.Card;
            _txtData.ForeColor = Theme.Text;
            _txtData.BorderStyle = BorderStyle.FixedSingle;
            Controls.Add(_txtData);

            UiButton browse = AddButton(Strings.T("settings.browse"), 414, 155, 80, 26, false);
            browse.Click += delegate { BrowseDataDir(); };

            _chkAutoStart = new CheckBox();
            _chkAutoStart.Text = Strings.T("settings.autostart");
            _chkAutoStart.AutoSize = true;
            _chkAutoStart.Font = Theme.F9;
            _chkAutoStart.ForeColor = Theme.Text;
            _chkAutoStart.BackColor = Theme.Window;
            _chkAutoStart.Checked = settings.AutoStart;
            _chkAutoStart.Location = new Point(24, 202);
            Controls.Add(_chkAutoStart);

            AddLabel(Strings.T("settings.language"), 24, 246, Theme.F9, Theme.Text, Theme.Window);
            _cboLanguage = new ComboBox();
            _cboLanguage.DropDownStyle = ComboBoxStyle.DropDownList;
            _cboLanguage.FlatStyle = FlatStyle.Flat;
            _cboLanguage.BackColor = Theme.Card;
            _cboLanguage.ForeColor = Theme.Text;
            _cboLanguage.Items.Add(Strings.T("settings.language.auto"));
            _cboLanguage.Items.Add(Strings.T("settings.language.zh"));
            _cboLanguage.Items.Add(Strings.T("settings.language.en"));
            _cboLanguage.SelectedIndex = settings.Language == Strings.Chinese ? 1 : (settings.Language == Strings.English ? 2 : 0);
            _cboLanguage.SetBounds(180, 242, 180, 24);
            Controls.Add(_cboLanguage);

            AddLabel(Strings.T("settings.languageNote"), 24, 276, Theme.F8, Theme.Dim, Theme.Window);

            if (_legacy)
            {
                AddLabel(Strings.T("settings.legacyNote"), 24, 302, Theme.F8, Theme.Orange, Theme.Window);
            }

            UiButton check = AddButton(Strings.T("settings.checkUpdate"), 24, 344, 130, 34, false);
            check.Click += delegate
            {
                using (UpdateForm form = new UpdateForm(null))
                {
                    form.ShowDialog(this);
                }
            };

            UiButton ok = AddButton(Strings.T("settings.ok"), 300, 444, 90, 34, true);
            ok.Click += delegate
            {
                if (!Apply()) return;
                DialogResult = DialogResult.OK;
                Close();
            };

            UiButton cancel = AddButton(Strings.T("settings.cancel"), 400, 444, 90, 34, false);
            cancel.DialogResult = DialogResult.Cancel;
            CancelButton = cancel;
        }

        private void BrowseDataDir()
        {
            using (FolderBrowserDialog dialog = new FolderBrowserDialog())
            {
                dialog.Description = Strings.T("settings.datadir");
                dialog.ShowNewFolderButton = true;
                try
                {
                    if (Directory.Exists(_txtData.Text)) dialog.SelectedPath = _txtData.Text;
                }
                catch { }
                if (dialog.ShowDialog(this) == DialogResult.OK) _txtData.Text = dialog.SelectedPath;
            }
        }

        private bool Apply()
        {
            string chosen = _txtData.Text.Trim();
            if (chosen.Length == 0) chosen = Settings.DefaultDataDir;

            try
            {
                Directory.CreateDirectory(chosen);
                string probe = Path.Combine(chosen, ".osc-write-test");
                File.WriteAllText(probe, "ok", new UTF8Encoding(false));
                File.Delete(probe);
            }
            catch (Exception ex)
            {
                Logger.Warn("数据目录不可写：" + chosen + " - " + ex.Message);
                MessageBox.Show(this, Strings.T("settings.badDir"), Strings.T("settings.title"),
                    MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return false;
            }

            _settings.Port = (int)_numPort.Value;
            if (string.Equals(chosen.TrimEnd('\\'), Settings.DefaultDataDir.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase))
                _settings.DataDir = "";
            else
                _settings.DataDir = chosen;
            _settings.AutoStart = _chkAutoStart.Checked;
            _settings.Language = _cboLanguage.SelectedIndex == 1 ? Strings.Chinese
                : (_cboLanguage.SelectedIndex == 2 ? Strings.English : Strings.Auto);
            _settings.Save();
            return true;
        }

        internal string DumpDiagnostics()
        {
            StringBuilder sb = new StringBuilder();
            sb.AppendLine("settings.portField=" + Bool(_numPort != null));
            sb.AppendLine("settings.dataDirField=" + Bool(_txtData != null));
            sb.AppendLine("settings.autostartField=" + Bool(_chkAutoStart != null));
            sb.AppendLine("settings.languageField=" + Bool(_cboLanguage != null));
            sb.AppendLine("settings.legacy=" + Bool(_legacy));
            sb.AppendLine("settings.height=" + ClientSize.Height);
            return sb.ToString();
        }

        private static string Bool(bool value)
        {
            return value ? "true" : "false";
        }
    }
}
