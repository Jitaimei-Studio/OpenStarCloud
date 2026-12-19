using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;

namespace OpenStarCloud
{
    /// <summary>Small dark confirmation dialog (replaces MessageBox for destructive actions).</summary>
    internal sealed class ConfirmDialog : Window
    {
        public bool Confirmed;

        public ConfirmDialog(Window owner, string title, string message, string confirmText)
        {
            Owner = owner;
            Title = title;
            Width = 440;
            Height = 230;
            WindowStartupLocation = WindowStartupLocation.CenterOwner;
            WindowStyle = WindowStyle.None;
            ResizeMode = ResizeMode.NoResize;
            Background = Ui.BgGradient;
            FontFamily = Ui.Font;
            Foreground = Ui.Text;
            UseLayoutRounding = true;

            Grid root = new Grid();
            root.RowDefinitions.Add(new RowDefinition { Height = new GridLength(46) });
            root.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
            root.RowDefinitions.Add(new RowDefinition { Height = new GridLength(58) });

            Grid bar = new Grid();
            bar.Margin = new Thickness(18, 0, 8, 0);
            bar.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            bar.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            TextBlock heading = Ui.Label(title, 15, Ui.Text, FontWeights.SemiBold);
            heading.VerticalAlignment = VerticalAlignment.Center;
            Grid.SetColumn(heading, 0);
            bar.Children.Add(heading);
            Button close = Ui.IconButton("×", true);
            close.Click += delegate { Close(); };
            Grid.SetColumn(close, 1);
            bar.Children.Add(close);
            bar.MouseLeftButtonDown += delegate(object sender, MouseButtonEventArgs e)
            {
                if (e.ChangedButton == MouseButton.Left)
                {
                    try { DragMove(); } catch { }
                }
            };
            Border titleBar = new Border();
            titleBar.BorderBrush = Ui.CardBorder;
            titleBar.BorderThickness = new Thickness(0, 0, 0, 1);
            titleBar.Child = bar;
            Grid.SetRow(titleBar, 0);
            root.Children.Add(titleBar);

            TextBlock text = Ui.Wrap(message, 12.5, Ui.Muted);
            text.Margin = new Thickness(22, 18, 22, 10);
            Grid.SetRow(text, 1);
            root.Children.Add(text);

            Border footer = new Border();
            footer.BorderBrush = Ui.CardBorder;
            footer.BorderThickness = new Thickness(0, 1, 0, 0);
            footer.Padding = new Thickness(18, 10, 18, 10);
            StackPanel buttons = new StackPanel();
            buttons.Orientation = Orientation.Horizontal;
            buttons.HorizontalAlignment = HorizontalAlignment.Right;
            Button cancel = Ui.SecondaryButton("取消");
            cancel.Width = 88;
            cancel.Click += delegate { Close(); };
            buttons.Children.Add(cancel);
            Button ok = Ui.PrimaryButton(confirmText);
            ok.Width = 100;
            ok.Margin = new Thickness(10, 0, 0, 0);
            ok.Click += delegate
            {
                Confirmed = true;
                Close();
            };
            buttons.Children.Add(ok);
            footer.Child = buttons;
            Grid.SetRow(footer, 2);
            root.Children.Add(footer);

            Border frame = new Border();
            frame.BorderBrush = Ui.CardBorder;
            frame.BorderThickness = new Thickness(1);
            frame.Child = root;
            Content = frame;
            Strings.Apply(this);
        }
    }
}
