using System;
using System.Drawing;
using System.Windows.Forms;

namespace OpenStarCloud.Legacy
{
    internal sealed class AboutForm : DarkDialog
    {
        public AboutForm(bool legacy)
        {
            Text = Strings.T("about.title");
            ClientSize = new Size(460, 400);
            HeaderTitle.Text = Strings.T("about.title");

            Label title = new Label();
            title.Text = AppInfo.WindowTitle;
            title.AutoSize = true;
            title.Font = Theme.F18B;
            title.ForeColor = Theme.Text;
            title.BackColor = Theme.Window;
            title.Location = new Point(24, 62);
            Controls.Add(title);

            Label sub = new Label();
            sub.Text = Strings.T("app.desktop") + " " + AppInfo.ClientVersion;
            sub.AutoSize = true;
            sub.Font = Theme.F9;
            sub.ForeColor = Theme.Muted;
            sub.BackColor = Theme.Window;
            sub.Location = new Point(26, 96);
            Controls.Add(sub);

            int y = 136;
            Row(Strings.T("about.client"), "v" + AppInfo.ClientVersion, ref y);
            Row(Strings.T("about.backend"), legacy ? BuildInfo.Legacy : ("v" + BuildInfo.Backend + " / Web v" + BuildInfo.Web), ref y);
            Row(Strings.T("about.es5"), BuildInfo.Es5, ref y);
            Row(Strings.T("about.es3"), BuildInfo.Es3, ref y);
            Row(Strings.T("about.mode"), legacy ? Strings.T("mode.legacy") : Strings.T("mode.go"), ref y);
            Row(Strings.T("about.os"), OsInfo.DisplayName + "  " + OsInfo.VersionText, ref y);
            Row(Strings.T("about.build"), BuildInfo.BuildDate, ref y);

            UiButton close = AddButton(Strings.T("about.close"), 346, 344, 90, 34, true);
            close.Click += delegate
            {
                DialogResult = DialogResult.OK;
                Close();
            };
            AcceptButton = close;
            CancelButton = close;
        }

        private void Row(string caption, string value, ref int y)
        {
            Label name = new Label();
            name.Text = caption;
            name.AutoSize = true;
            name.Font = Theme.F9;
            name.ForeColor = Theme.Muted;
            name.BackColor = Theme.Window;
            name.Location = new Point(24, y);
            Controls.Add(name);

            Label text = new Label();
            text.Text = value;
            text.AutoSize = true;
            text.Font = Theme.F9B;
            text.ForeColor = Theme.Text;
            text.BackColor = Theme.Window;
            text.Location = new Point(140, y);
            Controls.Add(text);

            y += 28;
        }
    }
}
