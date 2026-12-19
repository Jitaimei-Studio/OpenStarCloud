using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Threading;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using WinForms = System.Windows.Forms;

namespace OpenStarCloud
{
    /// <summary>Dark modal form for creating/editing an OpenList storage from the desktop.</summary>
    internal sealed class StorageDialog : Window
    {
        private sealed class FieldEditor
        {
            public DriverField Field;
            public FrameworkElement Control;
            public Func<object> GetValue;
        }

        private readonly StorageInfo _existing;
        private readonly List<FieldEditor> _additionEditors = new List<FieldEditor>();
        private readonly List<FieldEditor> _commonEditors = new List<FieldEditor>();

        private ComboBox _driverBox;
        private TextBox _mountBox;
        private TextBox _orderBox;
        private TextBox _remarkBox;
        private CheckBox _readOnlyBox;
        private StackPanel _additionPanel;
        private StackPanel _commonPanel;
        private Expander _commonExpander;
        private TextBlock _errorText;
        private Button _saveButton;
        private DriverInfo _driver;

        public bool Saved;

        public StorageDialog(Window owner, StorageInfo existing)
        {
            _existing = existing;
            Owner = owner;
            Title = existing == null ? "添加存储" : "编辑存储";
            Width = 760;
            Height = 780;
            WindowStartupLocation = WindowStartupLocation.CenterOwner;
            WindowStyle = WindowStyle.None;
            ResizeMode = ResizeMode.NoResize;
            Background = Ui.BgGradient;
            FontFamily = Ui.Font;
            Foreground = Ui.Text;
            UseLayoutRounding = true;
            BuildUi();
            if (existing != null) LoadExisting();
            else SelectDriver(StorageService.Drivers.Count > 0 ? StorageService.Drivers[0] : null);
        }

        private void BuildUi()
        {
            Grid root = new Grid();
            root.RowDefinitions.Add(new RowDefinition { Height = new GridLength(48) });
            root.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
            root.RowDefinitions.Add(new RowDefinition { Height = new GridLength(62) });

            // title bar
            Grid title = new Grid();
            title.Margin = new Thickness(18, 0, 10, 0);
            title.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            title.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            TextBlock heading = Ui.Label(_existing == null ? "添加存储" : "编辑存储", 16, Ui.Text, FontWeights.SemiBold);
            heading.VerticalAlignment = VerticalAlignment.Center;
            Grid.SetColumn(heading, 0);
            title.Children.Add(heading);
            Button close = Ui.IconButton("×", true);
            close.Click += delegate { Close(); };
            Grid.SetColumn(close, 1);
            title.Children.Add(close);
            title.MouseLeftButtonDown += delegate(object sender, MouseButtonEventArgs e)
            {
                if (e.ChangedButton == MouseButton.Left)
                {
                    try { DragMove(); } catch { }
                }
            };
            Border titleBar = new Border();
            titleBar.BorderBrush = Ui.CardBorder;
            titleBar.BorderThickness = new Thickness(0, 0, 0, 1);
            titleBar.Child = title;
            Grid.SetRow(titleBar, 0);
            root.Children.Add(titleBar);

            // content
            ScrollViewer scroll = new ScrollViewer();
            scroll.VerticalScrollBarVisibility = ScrollBarVisibility.Auto;
            scroll.HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled;
            StackPanel form = new StackPanel();
            form.Margin = new Thickness(22, 16, 22, 18);

            _errorText = Ui.Wrap("", 12, Ui.Red);
            _errorText.Visibility = Visibility.Collapsed;
            _errorText.Margin = new Thickness(0, 0, 0, 10);
            form.Children.Add(_errorText);

            _driverBox = new ComboBox();
            _driverBox.FontFamily = Ui.Font;
            _driverBox.FontSize = 13;
            _driverBox.Foreground = Ui.B("#111827");
            _driverBox.Background = Ui.B("#FFFFFF");
            _driverBox.BorderBrush = Ui.InputBorder;
            _driverBox.BorderThickness = new Thickness(1);
            _driverBox.Height = 36;
            _driverBox.Padding = new Thickness(8, 4, 8, 4);
            _driverBox.HorizontalContentAlignment = HorizontalAlignment.Left;
            _driverBox.SelectionChanged += delegate { OnDriverChanged(); };
            form.Children.Add(FieldRow("驱动", _driverBox, "从后端真实驱动列表中读取；含 Local、WebDAV、123 云盘、115 开放平台等。"));

            _mountBox = Ui.Input("/");
            form.Children.Add(FieldRow("挂载路径", _mountBox, "例如 / 或 /电影；已存在的路径会提示更换。"));

            Grid meta = new Grid();
            meta.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            meta.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(140) });
            _remarkBox = Ui.Input("");
            Grid.SetColumn(_remarkBox, 0);
            meta.Children.Add(_remarkBox);
            _orderBox = Ui.Input("0");
            _orderBox.Margin = new Thickness(10, 0, 0, 0);
            Grid.SetColumn(_orderBox, 1);
            meta.Children.Add(_orderBox);
            Grid remarkRow = FieldRow("备注 / 排序", meta, "备注仅用于管理页展示；排序数字越小越靠前。");
            form.Children.Add(remarkRow);

            _readOnlyBox = new CheckBox();
            _readOnlyBox.Content = Strings.T("只读");
            _readOnlyBox.Foreground = Ui.Text;
            _readOnlyBox.FontSize = 12.5;
            _readOnlyBox.VerticalAlignment = VerticalAlignment.Center;
            form.Children.Add(FieldRow("只读", _readOnlyBox,
                "OpenList 4.2.10 没有存储级只读字段；此标记保存在桌面端并显示在挂载列表，内嵌浏览本身以游客只读运行。"));

            TextBlock additionTitle = Ui.Label("驱动参数", 14, Ui.Text, FontWeights.SemiBold);
            additionTitle.Margin = new Thickness(0, 16, 0, 8);
            form.Children.Add(additionTitle);
            _additionPanel = new StackPanel();
            form.Children.Add(_additionPanel);

            _commonExpander = new Expander();
            _commonExpander.Header = "高级选项（缓存 / 代理 / 排序）";
            _commonExpander.Foreground = Ui.Muted;
            _commonExpander.FontSize = 12.5;
            _commonExpander.IsExpanded = false;
            _commonExpander.Margin = new Thickness(0, 16, 0, 0);
            _commonPanel = new StackPanel();
            _commonPanel.Margin = new Thickness(0, 8, 0, 0);
            _commonExpander.Content = _commonPanel;
            form.Children.Add(_commonExpander);

            scroll.Content = form;
            Grid.SetRow(scroll, 1);
            root.Children.Add(scroll);

            // footer
            Border footer = new Border();
            footer.BorderBrush = Ui.CardBorder;
            footer.BorderThickness = new Thickness(0, 1, 0, 0);
            footer.Padding = new Thickness(22, 12, 22, 12);
            Grid footerGrid = new Grid();
            footerGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            footerGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            TextBlock hint = Ui.Label("保存后会立即加载并刷新文件列表", 11, Ui.Dim, FontWeights.Normal);
            hint.VerticalAlignment = VerticalAlignment.Center;
            Grid.SetColumn(hint, 0);
            footerGrid.Children.Add(hint);
            StackPanel buttons = new StackPanel();
            buttons.Orientation = Orientation.Horizontal;
            Button cancel = Ui.SecondaryButton("取消");
            cancel.Width = 92;
            cancel.Click += delegate { Close(); };
            buttons.Children.Add(cancel);
            _saveButton = Ui.PrimaryButton("保存");
            _saveButton.Width = 108;
            _saveButton.Margin = new Thickness(10, 0, 0, 0);
            _saveButton.Click += delegate { Save(); };
            buttons.Children.Add(_saveButton);
            Grid.SetColumn(buttons, 1);
            footerGrid.Children.Add(buttons);
            footer.Child = footerGrid;
            Grid.SetRow(footer, 2);
            root.Children.Add(footer);

            Border frame = new Border();
            frame.BorderBrush = Ui.CardBorder;
            frame.BorderThickness = new Thickness(1);
            frame.Child = root;
            Content = frame;
            Strings.Apply(this);
        }

        private Grid FieldRow(string label, FrameworkElement control, string help)
        {
            StackPanel stack = new StackPanel();
            stack.Margin = new Thickness(0, 0, 0, 12);
            TextBlock lab = Ui.Label(label, 12.5, Ui.Text, FontWeights.SemiBold);
            stack.Children.Add(lab);
            control.Margin = new Thickness(0, 5, 0, 0);
            stack.Children.Add(control);
            if (!string.IsNullOrEmpty(help))
            {
                TextBlock hint = Ui.Wrap(help, 10.5, Ui.Dim);
                hint.Margin = new Thickness(0, 5, 0, 0);
                stack.Children.Add(hint);
            }
            Grid grid = new Grid();
            grid.Children.Add(stack);
            return grid;
        }

        private void SelectDriver(DriverInfo driver)
        {
            List<DriverInfo> items = new List<DriverInfo>(StorageService.Drivers);
            if (driver != null && !items.Contains(driver)) items.Add(driver);
            _driverBox.ItemsSource = items;
            _driverBox.SelectedItem = driver;
            if (driver == null) OnDriverChanged();
            Strings.Apply(this);
        }

        private void LoadExisting()
        {
            DriverInfo match = null;
            for (int i = 0; i < StorageService.Drivers.Count; i++)
            {
                if (string.Equals(StorageService.Drivers[i].Name, _existing.Driver, StringComparison.OrdinalIgnoreCase))
                {
                    match = StorageService.Drivers[i];
                    break;
                }
            }
            if (match == null)
            {
                match = new DriverInfo();
                match.Name = _existing.Driver;
            }
            _mountBox.Text = _existing.MountPath;
            _orderBox.Text = _existing.Order.ToString(CultureInfo.InvariantCulture);
            _remarkBox.Text = _existing.Remark;
            _readOnlyBox.IsChecked = _existing.ReadOnly;
            SelectDriver(match);
        }

        private void OnDriverChanged()
        {
            _driver = _driverBox.SelectedItem as DriverInfo;
            if (_driver == null || _additionPanel == null) return;

            Dictionary<string, object> additionValues = new Dictionary<string, object>();
            Dictionary<string, object> commonValues = new Dictionary<string, object>();
            if (_existing != null && string.Equals(_existing.Driver, _driver.Name, StringComparison.OrdinalIgnoreCase))
            {
                additionValues = _existing.Addition;
                commonValues = _existing.Raw;
            }

            _additionEditors.Clear();
            _commonEditors.Clear();
            _additionPanel.Children.Clear();
            _commonPanel.Children.Clear();

            for (int i = 0; i < _driver.Additional.Count; i++)
            {
                DriverField f = _driver.Additional[i];
                object raw = additionValues.ContainsKey(f.Name) ? additionValues[f.Name] : f.DefaultValue;
                FieldEditor editor = CreateEditor(f, raw);
                _additionEditors.Add(editor);
                _additionPanel.Children.Add(FieldRow(f.Label + (f.Required ? " *" : ""), editor.Control, f.Help));
            }

            for (int i = 0; i < _driver.Common.Count; i++)
            {
                DriverField f = _driver.Common[i];
                if (f.Name == "mount_path" || f.Name == "order" || f.Name == "remark") continue;
                object raw = commonValues.ContainsKey(f.Name) ? commonValues[f.Name] : f.DefaultValue;
                FieldEditor editor = CreateEditor(f, raw);
                _commonEditors.Add(editor);
                _commonPanel.Children.Add(FieldRow(f.Label + (f.Required ? " *" : ""), editor.Control, f.Help));
            }

            _commonExpander.Visibility = _commonEditors.Count > 0 ? Visibility.Visible : Visibility.Collapsed;
            Strings.Apply(this);
        }

        private FieldEditor CreateEditor(DriverField f, object raw)
        {
            string type = (f.Type ?? "string").ToLowerInvariant();
            string text = raw == null ? "" : Convert.ToString(raw, CultureInfo.InvariantCulture);

            if (type == "bool")
            {
                bool value;
                if (raw is bool) value = (bool)raw;
                else if (!bool.TryParse(text, out value)) value = false;
                CheckBox box = new CheckBox();
                box.Content = Strings.T("启用");
                box.IsChecked = value;
                box.Foreground = Ui.Text;
                box.FontSize = 12.5;
                box.VerticalAlignment = VerticalAlignment.Center;
                FieldEditor be = new FieldEditor();
                be.Field = f;
                be.Control = box;
                be.GetValue = delegate { return box.IsChecked == true; };
                return be;
            }

            if (type == "select")
            {
                ComboBox combo = new ComboBox();
                combo.FontFamily = Ui.Font;
                combo.FontSize = 12.5;
                combo.Foreground = Ui.B("#111827");
                combo.Background = Ui.B("#FFFFFF");
                combo.BorderBrush = Ui.InputBorder;
                combo.BorderThickness = new Thickness(1);
                combo.Height = 36;
                combo.Padding = new Thickness(8, 4, 8, 4);
                if (!f.Required)
                {
                    combo.Items.Add("");
                }
                string[] options = (f.Options ?? "").Split(new char[] { ',' }, StringSplitOptions.RemoveEmptyEntries);
                for (int i = 0; i < options.Length; i++) combo.Items.Add(options[i].Trim());
                string selected = string.IsNullOrEmpty(text) ? f.DefaultValue : text;
                if (!string.IsNullOrEmpty(selected))
                {
                    bool found = false;
                    for (int i = 0; i < combo.Items.Count; i++)
                    {
                        if (string.Equals(Convert.ToString(combo.Items[i]), selected, StringComparison.OrdinalIgnoreCase))
                        {
                            combo.SelectedIndex = i;
                            found = true;
                            break;
                        }
                    }
                    if (!found)
                    {
                        combo.Items.Add(selected);
                        combo.SelectedIndex = combo.Items.Count - 1;
                    }
                }
                else if (combo.Items.Count > 0)
                {
                    combo.SelectedIndex = 0;
                }
                FieldEditor se = new FieldEditor();
                se.Field = f;
                se.Control = combo;
                se.GetValue = delegate { return combo.SelectedItem == null ? "" : Convert.ToString(combo.SelectedItem); };
                return se;
            }

            bool isLocalRoot = string.Equals(f.Name, "root_folder_path", StringComparison.OrdinalIgnoreCase)
                && _driver != null && string.Equals(_driver.Name, "Local", StringComparison.OrdinalIgnoreCase);

            TextBox box2 = Ui.Input(text);
            if (type == "text")
            {
                box2.AcceptsReturn = true;
                box2.TextWrapping = TextWrapping.Wrap;
                box2.Height = 64;
                box2.VerticalScrollBarVisibility = ScrollBarVisibility.Auto;
            }
            else if (type == "number")
            {
                box2.Width = 140;
                box2.HorizontalAlignment = HorizontalAlignment.Left;
            }

            FieldEditor editor = new FieldEditor();
            editor.Field = f;
            if (isLocalRoot)
            {
                Grid row = new Grid();
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
                Grid.SetColumn(box2, 0);
                row.Children.Add(box2);
                Button browse = Ui.SecondaryButton("浏览…");
                browse.Width = 100;
                browse.Height = 36;
                browse.Margin = new Thickness(8, 0, 0, 0);
                browse.Click += delegate
                {
                    using (WinForms.FolderBrowserDialog dialog = new WinForms.FolderBrowserDialog())
                    {
                        dialog.Description = "选择本地目录";
                        try
                        {
                            if (Directory.Exists(box2.Text.Trim())) dialog.SelectedPath = box2.Text.Trim();
                        }
                        catch { }
                        if (dialog.ShowDialog() == WinForms.DialogResult.OK)
                        {
                            box2.Text = dialog.SelectedPath;
                        }
                    }
                };
                Grid.SetColumn(browse, 1);
                row.Children.Add(browse);
                editor.Control = row;
            }
            else
            {
                editor.Control = box2;
            }
            editor.GetValue = delegate { return box2.Text.Trim(); };
            return editor;
        }

        private void Save()
        {
            _errorText.Visibility = Visibility.Collapsed;
            DriverInfo driver = _driverBox.SelectedItem as DriverInfo;
            if (driver == null)
            {
                Error("请选择驱动。");
                return;
            }
            string mount = (_mountBox.Text ?? "").Trim().Replace('\\', '/');
            if (mount.Length == 0) mount = "/";
            if (!mount.StartsWith("/")) mount = "/" + mount;
            while (mount.Length > 1 && mount.EndsWith("/")) mount = mount.Substring(0, mount.Length - 1);
            int order;
            if (!int.TryParse((_orderBox.Text ?? "").Trim(), out order))
            {
                Error("排序需要填写整数。");
                return;
            }
            if (StorageService.HasMountPath(mount, _existing == null ? 0 : _existing.Id))
            {
                Error("挂载路径 " + mount + " 已存在，请换一个。");
                return;
            }

            for (int i = 0; i < _additionEditors.Count + _commonEditors.Count; i++)
            {
                FieldEditor editor = i < _additionEditors.Count ? _additionEditors[i] : _commonEditors[i - _additionEditors.Count];
                if (!editor.Field.Required || string.Equals(editor.Field.Type, "bool", StringComparison.OrdinalIgnoreCase)) continue;
                string value = Convert.ToString(editor.GetValue(), CultureInfo.InvariantCulture);
                if (string.IsNullOrEmpty(value))
                {
                    Error("请填写：" + editor.Field.Label);
                    return;
                }
            }

            Dictionary<string, object> addition = Collect(_additionEditors);
            Dictionary<string, object> common = Collect(_commonEditors);

            if (string.Equals(driver.Name, "Local", StringComparison.OrdinalIgnoreCase))
            {
                object root;
                if (!addition.TryGetValue("root_folder_path", out root) || string.IsNullOrEmpty(Convert.ToString(root)))
                {
                    Error("请选择本地目录。");
                    return;
                }
                string rootPath = Convert.ToString(root);
                if (rootPath == "/" || rootPath == "\\")
                {
                    Error("请用“浏览…”选择一个实际的本地文件夹，不能使用默认的 /。");
                    return;
                }
                if (!Directory.Exists(rootPath))
                {
                    Error("本地目录不存在：" + rootPath);
                    return;
                }
            }

            _saveButton.IsEnabled = false;
            string remark = (_remarkBox.Text ?? "").Trim();
            bool readOnly = _readOnlyBox.IsChecked == true;
            int id;
            ThreadPool.QueueUserWorkItem(delegate
            {
                bool ok;
                if (_existing == null)
                {
                    ok = StorageService.Create(driver, mount, order, remark, readOnly, common, addition, out id);
                }
                else
                {
                    ok = StorageService.Update(_existing, driver, mount, order, remark, readOnly, _existing.Disabled, common, addition);
                }
                string error = StorageService.LastError;
                Dispatcher.BeginInvoke(new Action(delegate
                {
                    if (ok)
                    {
                        Saved = true;
                        Close();
                    }
                    else
                    {
                        _saveButton.IsEnabled = true;
                        Error("保存失败：" + error);
                    }
                }));
            });
        }

        private Dictionary<string, object> Collect(List<FieldEditor> editors)
        {
            Dictionary<string, object> values = new Dictionary<string, object>();
            for (int i = 0; i < editors.Count; i++)
            {
                FieldEditor editor = editors[i];
                object value = editor.GetValue();
                string type = (editor.Field.Type ?? "string").ToLowerInvariant();
                if (type == "bool")
                {
                    values[editor.Field.Name] = value is bool ? value : Convert.ToBoolean(value);
                }
                else if (type == "number")
                {
                    int number;
                    if (!int.TryParse(Convert.ToString(value, CultureInfo.InvariantCulture), out number)) number = 0;
                    values[editor.Field.Name] = number;
                }
                else
                {
                    values[editor.Field.Name] = Convert.ToString(value, CultureInfo.InvariantCulture);
                }
            }
            return values;
        }

        private void Error(string message)
        {
            _errorText.Text = message;
            _errorText.Visibility = Visibility.Visible;
        }

        /// <summary>Test hook: select Local, mount "/" and fill the local folder path.</summary>
        public void AutoFillLocal(string directory)
        {
            DriverInfo local = null;
            for (int i = 0; i < StorageService.Drivers.Count; i++)
            {
                if (string.Equals(StorageService.Drivers[i].Name, "Local", StringComparison.OrdinalIgnoreCase))
                {
                    local = StorageService.Drivers[i];
                    break;
                }
            }
            if (local != null)
            {
                _driverBox.SelectedItem = local;
                OnDriverChanged();
            }
            _mountBox.Text = "/";
            _orderBox.Text = "0";
            _remarkBox.Text = Strings.T("桌面端添加");
            TextBox root = FindRootTextBox();
            if (root != null) root.Text = directory;
        }

        private TextBox FindRootTextBox()
        {
            for (int i = 0; i < _additionEditors.Count; i++)
            {
                FieldEditor editor = _additionEditors[i];
                if (!string.Equals(editor.Field.Name, "root_folder_path", StringComparison.OrdinalIgnoreCase)) continue;
                Grid grid = editor.Control as Grid;
                if (grid != null && grid.Children.Count > 0) return grid.Children[0] as TextBox;
                return editor.Control as TextBox;
            }
            return null;
        }

        /// <summary>Test hook: invoke the exact Save() path used by the Save button.</summary>
        public void TriggerSave()
        {
            Save();
        }

        /// <summary>Test hook: render the dialog to PNG (WPF chrome cannot be captured by PrintWindow).</summary>
        public void CaptureToFile(string path)
        {
            try
            {
                Show();
                UpdateLayout();
                int width = (int)Math.Max(1, ActualWidth);
                int height = (int)Math.Max(1, ActualHeight);
                RenderTargetBitmap bitmap = new RenderTargetBitmap(width, height, 96, 96, PixelFormats.Pbgra32);
                bitmap.Render(this);
                PngBitmapEncoder encoder = new PngBitmapEncoder();
                encoder.Frames.Add(BitmapFrame.Create(bitmap));
                using (System.IO.FileStream stream = new System.IO.FileStream(path, System.IO.FileMode.Create, System.IO.FileAccess.Write))
                {
                    encoder.Save(stream);
                }
                Logger.Info("存储表单截图已保存：" + path);
            }
            catch (Exception ex)
            {
                Logger.Error("存储表单截图失败：" + ex);
            }
            finally
            {
                Close();
            }
        }
    }
}
