using System;
using System.Drawing;
using System.Windows.Forms;

namespace OpenStarCloud
{
    /// <summary>Tray icon + dark context menu (WinForms NotifyIcon is the most compatible tray API).</summary>
    internal sealed class TrayHost : IDisposable
    {
        private NotifyIcon _icon;
        private ContextMenuStrip _menu;
        private bool _balloonShown;

        public event EventHandler OpenRequested;
        public event EventHandler SettingsRequested;
        public event EventHandler OpenDataRequested;
        public event EventHandler RestartRequested;
        public event EventHandler ExitRequested;

        public TrayHost()
        {
            _icon = new NotifyIcon();
            _icon.Icon = Ui.LoadIcon("OpenStarCloud.Resources.app.ico");
            _icon.Text = Strings.T("OpenStarCloud 桌面版");
            _icon.Visible = true;
            _icon.DoubleClick += delegate { Raise(OpenRequested); };
            _menu = BuildMenu();
            _icon.ContextMenuStrip = _menu;
        }

        private ContextMenuStrip BuildMenu()
        {
            ContextMenuStrip menu = new ContextMenuStrip();
            menu.Font = new Font("Microsoft YaHei", 10f, System.Drawing.FontStyle.Regular);
            menu.BackColor = Color.FromArgb(23, 31, 45);
            menu.ForeColor = Color.FromArgb(232, 238, 248);
            menu.ShowImageMargin = false;
            menu.MinimumSize = new Size(190, 0);
            menu.Padding = new Padding(4, 4, 4, 4);
            menu.Renderer = new ToolStripProfessionalRenderer(new DarkMenuColors());
            ((ToolStripProfessionalRenderer)menu.Renderer).RoundedEdges = false;

            ToolStripMenuItem open = Item(Strings.T("打开界面"));
            open.Font = new Font(menu.Font, System.Drawing.FontStyle.Bold);
            open.Click += delegate { Raise(OpenRequested); };
            menu.Items.Add(open);

            ToolStripMenuItem settings = Item(Strings.T("设置"));
            settings.Click += delegate { Raise(SettingsRequested); };
            menu.Items.Add(settings);

            menu.Items.Add(new ToolStripSeparator());

            ToolStripMenuItem data = Item(Strings.T("打开数据目录"));
            data.Click += delegate { Raise(OpenDataRequested); };
            menu.Items.Add(data);

            ToolStripMenuItem restart = Item(Strings.T("重启服务"));
            restart.Click += delegate { Raise(RestartRequested); };
            menu.Items.Add(restart);

            menu.Items.Add(new ToolStripSeparator());

            ToolStripMenuItem exit = Item(Strings.T("退出"));
            exit.Click += delegate { Raise(ExitRequested); };
            menu.Items.Add(exit);

            return menu;
        }

        private static ToolStripMenuItem Item(string text)
        {
            ToolStripMenuItem item = new ToolStripMenuItem(text);
            item.ForeColor = Color.FromArgb(232, 238, 248);
            item.Padding = new Padding(10, 5, 10, 5);
            return item;
        }

        public void ShowBalloonOnce()
        {
            if (_balloonShown) return;
            _balloonShown = true;
            try
            {
                _icon.ShowBalloonTip(3500, "OpenStarCloud",
                    Strings.T("已最小化到托盘，双击图标可重新打开界面。"), ToolTipIcon.Info);
            }
            catch { }
        }

        public void ShowMenuDemo()
        {
            try
            {
                Rectangle area = Screen.PrimaryScreen.WorkingArea;
                _menu.Show(new Point(area.Right - 300, area.Bottom - 340));
            }
            catch { }
        }

        /// <summary>Render the dark tray menu to a PNG (used for the delivery screenshots).</summary>
        public void SaveMenuImage(string path)
        {
            try
            {
                if (_menu == null) return;
                if (!_menu.Visible)
                {
                    Rectangle area = Screen.PrimaryScreen.WorkingArea;
                    _menu.Show(new Point(area.Right - 300, area.Bottom - 340));
                }
                System.Windows.Forms.Application.DoEvents();
                _menu.PerformLayout();
                int width = Math.Max(1, _menu.Width);
                int height = Math.Max(1, _menu.Height);
                using (Bitmap bmp = new Bitmap(width, height))
                {
                    _menu.DrawToBitmap(bmp, new Rectangle(0, 0, width, height));
                    bmp.Save(path, System.Drawing.Imaging.ImageFormat.Png);
                }
                _menu.Close();
                Logger.Info("托盘菜单截图已保存：" + path);
            }
            catch (Exception ex)
            {
                Logger.Warn("托盘菜单截图失败：" + ex.Message);
            }
        }

        private void Raise(EventHandler handler)
        {
            if (handler != null)
            {
                try { handler(this, EventArgs.Empty); } catch { }
            }
        }

        public void Dispose()
        {
            try
            {
                if (_icon != null)
                {
                    _icon.Visible = false;
                    _icon.Dispose();
                    _icon = null;
                }
                if (_menu != null)
                {
                    _menu.Dispose();
                    _menu = null;
                }
            }
            catch { }
        }

        private sealed class DarkMenuColors : ProfessionalColorTable
        {
            public override Color ToolStripDropDownBackground { get { return Color.FromArgb(23, 31, 45); } }
            public override Color ImageMarginGradientBegin { get { return Color.FromArgb(23, 31, 45); } }
            public override Color ImageMarginGradientMiddle { get { return Color.FromArgb(23, 31, 45); } }
            public override Color ImageMarginGradientEnd { get { return Color.FromArgb(23, 31, 45); } }
            public override Color MenuBorder { get { return Color.FromArgb(58, 74, 100); } }
            public override Color MenuItemBorder { get { return Color.FromArgb(79, 141, 255); } }
            public override Color MenuItemSelected { get { return Color.FromArgb(38, 52, 74); } }
            public override Color SeparatorDark { get { return Color.FromArgb(45, 58, 80); } }
            public override Color SeparatorLight { get { return Color.FromArgb(35, 45, 62); } }
            public override Color ToolStripBorder { get { return Color.FromArgb(58, 74, 100); } }
        }
    }
}
