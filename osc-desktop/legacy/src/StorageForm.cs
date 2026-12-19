using System;
using System.Drawing;
using System.Threading;
using System.Windows.Forms;

namespace OpenStarCloud.Legacy
{
    /// <summary>Storage list with edit/enable/disable/delete.</summary>
    internal sealed class StorageForm : DarkDialog
    {
        private readonly string _baseUrl;
        private Panel _list;
        private Label _count;

        /// <summary>Raised after a storage was created, edited, enabled/disabled or deleted.</summary>
        public event EventHandler Changed;

        public StorageForm(string baseUrl)
        {
            _baseUrl = baseUrl;
            Text = Strings.T("storage.manage");
            ClientSize = new Size(680, 560);
            HeaderTitle.Text = Strings.T("storage.manage");

            _count = AddLabel("", 24, 62, Theme.F9, Theme.Muted, Theme.Window);

            _list = new Panel();
            _list.SetBounds(24, 90, 632, 390);
            _list.BackColor = Theme.Window;
            _list.AutoScroll = true;
            Controls.Add(_list);

            UiButton close = AddButton(Strings.T("storage.close"), 566, 500, 90, 34, true);
            close.Click += delegate
            {
                DialogResult = DialogResult.OK;
                Close();
            };

            Load += delegate { RefreshList(); };
        }

        private void RefreshList()
        {
            _count.Text = Strings.T("storage.loading");
            Thread thread = new Thread(delegate()
            {
                AdminApi.SetBase(_baseUrl);
                bool ok = StorageService.Load();
                string error = StorageService.LastError;
                try
                {
                    BeginInvoke(new EventHandler(delegate { Render(ok, error); }));
                }
                catch { }
            });
            thread.IsBackground = true;
            thread.Name = "osc-legacy-storage-list";
            thread.Start();
        }

        private void Render(bool ok, string error)
        {
            if (IsDisposed) return;
            _list.Controls.Clear();

            if (!ok)
            {
                _count.Text = AdminApi.Unsupported ? error : Strings.T("storage.loadFailed") + error;
                return;
            }

            _count.Text = Strings.Format("storage.total", StorageService.Items.Count, StorageService.EnabledCount);
            if (StorageService.Items.Count == 0)
            {
                Label empty = new Label();
                empty.Text = Strings.T("storage.empty");
                empty.AutoSize = true;
                empty.Font = Theme.F9;
                empty.ForeColor = Theme.Muted;
                empty.BackColor = Theme.Window;
                empty.Location = new Point(8, 20);
                _list.Controls.Add(empty);
                return;
            }

            for (int i = 0; i < StorageService.Items.Count; i++)
            {
                StorageItem item = StorageService.Items[i];
                Card row = new Card();
                row.SetBounds(0, i * 70, 610, 62);
                _list.Controls.Add(row);

                Label path = new Label();
                path.Text = item.MountPath;
                path.AutoSize = true;
                path.Font = Theme.F10B;
                path.ForeColor = Theme.Text;
                path.BackColor = Theme.Card;
                path.Location = new Point(14, 10);
                row.Controls.Add(path);

                Label detail = new Label();
                detail.Text = item.DriverLabel + "   ·   "
                    + (item.Disabled ? Strings.T("storage.disabled") : Strings.T("storage.enabled"))
                    + (item.Remark.Length > 0 ? "   ·   " + item.Remark : "");
                detail.AutoSize = true;
                detail.Font = Theme.F8;
                detail.ForeColor = item.Disabled ? Theme.Muted : Theme.Green;
                detail.BackColor = Theme.Card;
                detail.Location = new Point(14, 34);
                row.Controls.Add(detail);

                int id = item.Id;
                bool disabled = item.Disabled;

                UiButton edit = new UiButton();
                edit.Text = Strings.T("storage.edit");
                edit.Font = Theme.F8;
                edit.DrawBorder = true;
                edit.SetBounds(330, 16, 64, 30);
                edit.Click += delegate { EditStorage(item); };
                row.Controls.Add(edit);

                UiButton toggle = new UiButton();
                toggle.Text = disabled ? Strings.T("storage.enable") : Strings.T("storage.disable");
                toggle.Font = Theme.F8;
                toggle.SetBounds(402, 16, 74, 30);
                toggle.Click += delegate
                {
                    if (!StorageService.SetEnabled(id, disabled)) ReportError(StorageService.LastError);
                    else NotifyChanged();
                    RefreshList();
                };
                row.Controls.Add(toggle);

                UiButton delete = new UiButton();
                delete.Text = Strings.T("storage.delete");
                delete.Font = Theme.F8;
                delete.FillColor = Color.FromArgb(70, 34, 38);
                delete.HoverColor = Color.FromArgb(96, 44, 50);
                delete.SetBounds(484, 16, 74, 30);
                delete.Click += delegate
                {
                    DialogResult result = MessageBox.Show(this,
                        Strings.Format("storage.deleteConfirm", item.MountPath),
                        Strings.T("storage.deleteTitle"),
                        MessageBoxButtons.YesNo, MessageBoxIcon.Warning);
                    if (result != DialogResult.Yes) return;
                    if (!StorageService.Delete(id)) ReportError(StorageService.LastError);
                    else NotifyChanged();
                    RefreshList();
                };
                row.Controls.Add(delete);
            }
        }

        private void EditStorage(StorageItem item)
        {
            using (StorageEditDialog dialog = new StorageEditDialog(item))
            {
                if (dialog.ShowDialog(this) != DialogResult.OK) return;

                string error = "";
                Cursor = Cursors.WaitCursor;
                bool ok = StorageService.Update(item, dialog.MountPath, dialog.Remark, out error);
                Cursor = Cursors.Default;

                if (!ok)
                {
                    ReportError(error);
                    return;
                }
                NotifyChanged();
                RefreshList();
            }
        }

        private void ReportError(string message)
        {
            if (string.IsNullOrEmpty(message)) message = Strings.T("storage.updateFailed");
            MessageBox.Show(this, message, Strings.T("error.title"), MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }

        private void NotifyChanged()
        {
            EventHandler handler = Changed;
            if (handler == null) return;
            try { handler(this, EventArgs.Empty); }
            catch { }
        }
    }

    /// <summary>Small editor for mount_path/remark (POST /api/admin/storage/update).</summary>
    internal sealed class StorageEditDialog : DarkDialog
    {
        private readonly TextBox _txtMount;
        private readonly TextBox _txtRemark;

        public string MountPath
        {
            get { return _txtMount.Text.Trim(); }
        }

        public string Remark
        {
            get { return _txtRemark.Text.Trim(); }
        }

        public StorageEditDialog(StorageItem item)
        {
            Text = Strings.T("storage.editTitle");
            ClientSize = new Size(460, 320);
            HeaderTitle.Text = Strings.T("storage.editTitle");

            AddLabel(Strings.T("storage.mountPath"), 24, 64, Theme.F9, Theme.Text, Theme.Window);
            _txtMount = new TextBox();
            _txtMount.SetBounds(24, 88, 400, 24);
            _txtMount.Text = item == null ? "/" : item.MountPath;
            _txtMount.BackColor = Theme.Card;
            _txtMount.ForeColor = Theme.Text;
            _txtMount.BorderStyle = BorderStyle.FixedSingle;
            Controls.Add(_txtMount);

            AddLabel(Strings.T("storage.remark"), 24, 128, Theme.F9, Theme.Text, Theme.Window);
            _txtRemark = new TextBox();
            _txtRemark.SetBounds(24, 152, 400, 24);
            _txtRemark.Text = item == null ? "" : item.Remark;
            _txtRemark.BackColor = Theme.Card;
            _txtRemark.ForeColor = Theme.Text;
            _txtRemark.BorderStyle = BorderStyle.FixedSingle;
            Controls.Add(_txtRemark);

            AddLabel(Strings.T("storage.mountHint"), 24, 186, Theme.F8, Theme.Dim, Theme.Window);

            UiButton ok = AddButton(Strings.T("storage.save"), 250, 262, 90, 34, true);
            ok.Click += delegate
            {
                if (!ValidateMount()) return;
                DialogResult = DialogResult.OK;
                Close();
            };

            UiButton cancel = AddButton(Strings.T("storage.cancel"), 350, 262, 90, 34, false);
            cancel.DialogResult = DialogResult.Cancel;
            CancelButton = cancel;
        }

        private bool ValidateMount()
        {
            string mount = MountPath;
            if (mount.Length < 2 || mount[0] != '/')
                return Warn(Strings.T("storage.badMount"));
            for (int i = 0; i < mount.Length; i++)
            {
                if (char.IsWhiteSpace(mount[i])) return Warn(Strings.T("storage.badMount"));
            }
            return true;
        }

        private bool Warn(string message)
        {
            MessageBox.Show(this, message, Strings.T("storage.editTitle"),
                MessageBoxButtons.OK, MessageBoxIcon.Warning);
            _txtMount.Focus();
            return false;
        }
    }
}
