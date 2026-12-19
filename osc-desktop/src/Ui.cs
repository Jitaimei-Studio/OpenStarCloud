using System;
using System.IO;
using System.Reflection;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Effects;
using System.Windows.Media.Imaging;

namespace OpenStarCloud
{
    /// <summary>Dark theme palette and small WPF control factories (code-only, no XAML).</summary>
    internal static class Ui
    {
        public static readonly FontFamily Font = new FontFamily("Microsoft YaHei, SimSun");
        private static bool _light;
        public static bool IsLight { get { return _light; } }
        public static void SetLight(bool light) { _light = light; }

        public static SolidColorBrush Text { get { return B(_light ? "#1B2430" : "#E8EEF8"); } }
        public static SolidColorBrush Muted { get { return B(_light ? "#53657A" : "#93A4BC"); } }
        public static SolidColorBrush Dim { get { return B(_light ? "#7A8A9E" : "#6B7C94"); } }
        public static SolidColorBrush Accent { get { return B(_light ? "#2F6FE4" : "#4F8DFF"); } }
        public static SolidColorBrush AccentHover { get { return B(_light ? "#4A86F0" : "#6AA2FF"); } }
        public static SolidColorBrush AccentPressed { get { return B(_light ? "#245BC4" : "#3C79E8"); } }
        public static SolidColorBrush Green { get { return B(_light ? "#16824A" : "#3DD68C"); } }
        public static SolidColorBrush Amber { get { return B(_light ? "#9A6200" : "#F5B955"); } }
        public static SolidColorBrush Red { get { return B(_light ? "#B4232A" : "#FF6B6B"); } }
        public static SolidColorBrush CardBg { get { return B(_light ? "#FFFFFF" : "#171F2D"); } }
        public static SolidColorBrush CardBorder { get { return B(_light ? "#D5DEEA" : "#263246"); } }
        public static SolidColorBrush SideBg { get { return B(_light ? "#EEF3F9" : "#0D131E"); } }
        public static SolidColorBrush BtnBg { get { return B(_light ? "#E7EDF5" : "#222C3D"); } }
        public static SolidColorBrush BtnHover { get { return B(_light ? "#DCE6F2" : "#2C3A51"); } }
        public static SolidColorBrush BtnPressed { get { return B(_light ? "#CFDBEA" : "#1B2536"); } }
        public static SolidColorBrush InputBg { get { return B(_light ? "#FFFFFF" : "#0E1521"); } }
        public static SolidColorBrush InputBorder { get { return B(_light ? "#C9D5E4" : "#2A3950"); } }
        public static SolidColorBrush NavActive { get { return B(_light ? "#DCE8F8" : "#1B2A42"); } }
        public static SolidColorBrush NavHover { get { return B(_light ? "#E6EEF8" : "#16202F"); } }
        public static SolidColorBrush PanelBg { get { return B(_light ? "#F7FAFE" : "#121A27"); } }
        public static SolidColorBrush ToastErrorBg { get { return B(_light ? "#FDECEE" : "#3A1E24"); } }
        public static SolidColorBrush ToastSuccessBg { get { return B(_light ? "#EAF7F0" : "#173326"); } }
        public static SolidColorBrush White { get { return B("#FFFFFF"); } }
        public static LinearGradientBrush BgGradient { get { return MakeBackground(); } }
        public static SolidColorBrush B(string hex)
        {
            try
            {
                Color c = (Color)ColorConverter.ConvertFromString(hex);
                SolidColorBrush b = new SolidColorBrush(c);
                b.Freeze();
                return b;
            }
            catch
            {
                return Brushes.Transparent;
            }
        }

        public static SolidColorBrush WithAlpha(SolidColorBrush source, byte alpha)
        {
            Color c = source.Color;
            SolidColorBrush b = new SolidColorBrush(Color.FromArgb(alpha, c.R, c.G, c.B));
            b.Freeze();
            return b;
        }

        private static LinearGradientBrush MakeBackground()
        {
            LinearGradientBrush b = new LinearGradientBrush();
            b.StartPoint = new Point(0, 0);
            b.EndPoint = new Point(1, 1);
            if (_light)
            {
                b.GradientStops.Add(new GradientStop(Color.FromRgb(0xF7, 0xFA, 0xFE), 0));
                b.GradientStops.Add(new GradientStop(Color.FromRgb(0xED, 0xF3, 0xFA), 0.55));
                b.GradientStops.Add(new GradientStop(Color.FromRgb(0xE2, 0xEA, 0xF5), 1));
            }
            else
            {
                b.GradientStops.Add(new GradientStop(Color.FromRgb(0x17, 0x1E, 0x2D), 0));
                b.GradientStops.Add(new GradientStop(Color.FromRgb(0x10, 0x16, 0x22), 0.55));
                b.GradientStops.Add(new GradientStop(Color.FromRgb(0x0A, 0x0E, 0x16), 1));
            }
            b.Freeze();
            return b;
        }

        public static RadialGradientBrush MakeGlow()
        {
            RadialGradientBrush b = new RadialGradientBrush();
            b.GradientOrigin = new Point(0.3, 0.2);
            b.Center = new Point(0.3, 0.2);
            b.RadiusX = 0.7;
            b.RadiusY = 0.8;
            if (_light)
            {
                b.GradientStops.Add(new GradientStop(Color.FromArgb(55, 120, 165, 245), 0));
                b.GradientStops.Add(new GradientStop(Color.FromArgb(0, 120, 165, 245), 1));
            }
            else
            {
                b.GradientStops.Add(new GradientStop(Color.FromArgb(60, 70, 120, 220), 0));
                b.GradientStops.Add(new GradientStop(Color.FromArgb(0, 70, 120, 220), 1));
            }
            b.Freeze();
            return b;
        }

        public static TextBlock Label(string text, double size, Brush color, FontWeight weight)
        {
            TextBlock t = new TextBlock();
            t.Text = Strings.T(text);
            t.FontFamily = Font;
            t.FontSize = size;
            t.Foreground = color;
            t.FontWeight = weight;
            t.TextWrapping = TextWrapping.NoWrap;
            return t;
        }

        public static TextBlock Wrap(string text, double size, Brush color)
        {
            TextBlock t = Label(text, size, color, FontWeights.Normal);
            t.TextWrapping = TextWrapping.Wrap;
            t.LineHeight = size * 1.55;
            return t;
        }

        public static Border Card(UIElement child)
        {
            Border b = new Border();
            b.Background = CardBg;
            b.BorderBrush = CardBorder;
            b.BorderThickness = new Thickness(1);
            b.CornerRadius = new CornerRadius(12);
            b.Child = child;
            if (!AppPaths.IsXp)
            {
                DropShadowEffect fx = new DropShadowEffect();
                fx.Color = Colors.Black;
                fx.BlurRadius = 22;
                fx.ShadowDepth = 0;
                fx.Opacity = _light ? 0.12 : 0.30;
                b.Effect = fx;
            }
            return b;
        }

        public static Border Pill(string text, SolidColorBrush color)
        {
            Border b = new Border();
            b.CornerRadius = new CornerRadius(10);
            b.Padding = new Thickness(9, 3, 9, 3);
            b.Background = WithAlpha(color, 0x22);
            b.BorderBrush = WithAlpha(color, 0x55);
            b.BorderThickness = new Thickness(1);
            TextBlock t = Label(text, 11, color, FontWeights.SemiBold);
            b.Child = t;
            return b;
        }

        public static Button PrimaryButton(string text)
        {
            return MakeButton(text, Accent, AccentHover, AccentPressed, White, new Thickness(0), false, false);
        }

        public static Button SecondaryButton(string text)
        {
            return MakeButton(text, BtnBg, BtnHover, BtnPressed, Text, new Thickness(1), false, false);
        }

        public static Button SmallButton(string text, bool danger)
        {
            Button b = SecondaryButton(text);
            b.MinHeight = 30;
            b.Padding = new Thickness(10, 5, 10, 5);
            b.FontSize = 12;
            if (danger) b.Foreground = Red;
            return b;
        }

        public static Button OutlineButton(string text)
        {
            if (_light)
                return MakeButton(text, B("#FFFFFF"), B("#EAF2FF"), B("#DCE8FA"), B("#1F5FCC"), new Thickness(1), true, false);
            return MakeButton(text, B("#101A2A"), B("#16263D"), B("#0D1624"), Accent, new Thickness(1), true, false);
        }

        public static Button LinkButton(string text)
        {
            Button b = new Button();
            b.Content = Strings.T(text);
            b.FontFamily = Font;
            b.FontSize = 12.5;
            b.Foreground = Accent;
            b.Background = Brushes.Transparent;
            b.BorderThickness = new Thickness(0);
            b.Padding = new Thickness(0);
            b.Cursor = Cursors.Hand;
            b.FocusVisualStyle = null;
            b.Template = SimpleTextTemplate();
            return b;
        }

        public static Button MakeButton(string text, SolidColorBrush bg, SolidColorBrush hover, SolidColorBrush pressed,
            SolidColorBrush fg, Thickness border, bool accentBorder, bool dummy)
        {
            Button b = new Button();
            b.Content = Strings.T(text);
            b.FontFamily = Font;
            b.FontSize = 13;
            b.FontWeight = FontWeights.SemiBold;
            Style style = new Style(typeof(Button));
            style.Setters.Add(new Setter(Control.ForegroundProperty, fg));
            Trigger disabledStyle = new Trigger();
            disabledStyle.Property = UIElement.IsEnabledProperty;
            disabledStyle.Value = false;
            disabledStyle.Setters.Add(new Setter(Control.ForegroundProperty, Muted));
            disabledStyle.Setters.Add(new Setter(UIElement.OpacityProperty, 0.8));
            style.Triggers.Add(disabledStyle);
            b.Style = style;
            b.Background = bg;
            b.BorderBrush = accentBorder ? WithAlpha(Accent, 0x66) : CardBorder;
            b.BorderThickness = border;
            b.Padding = new Thickness(18, 9, 18, 9);
            b.Cursor = Cursors.Hand;
            b.MinHeight = 38;
            b.FocusVisualStyle = null;
            b.Template = ButtonTemplate(hover, pressed);
            return b;
        }

        public static Button IconButton(string glyph, bool danger)
        {
            Button b = new Button();
            b.Content = glyph;
            b.FontFamily = Font;
            b.FontSize = 15;
            b.Foreground = danger ? Text : Muted;
            b.Background = Brushes.Transparent;
            b.BorderThickness = new Thickness(0);
            b.Width = 40;
            b.Height = 30;
            b.Cursor = Cursors.Hand;
            b.FocusVisualStyle = null;
            b.Template = IconButtonTemplate(danger);
            return b;
        }

        public static Button NavButton(string text)
        {
            Button b = new Button();
            b.Content = Strings.T(text);
            b.FontFamily = Font;
            b.FontSize = 13.5;
            b.FontWeight = FontWeights.Medium;
            b.Foreground = Muted;
            b.Background = Brushes.Transparent;
            b.BorderThickness = new Thickness(0);
            b.Padding = new Thickness(14, 10, 14, 10);
            b.HorizontalContentAlignment = HorizontalAlignment.Left;
            b.Cursor = Cursors.Hand;
            b.FocusVisualStyle = null;
            b.Margin = new Thickness(0, 3, 0, 0);
            b.Template = NavTemplate();
            return b;
        }

        public static TextBox Input(string text)
        {
            TextBox t = new TextBox();
            t.Text = Strings.T(text);
            t.FontFamily = Font;
            t.FontSize = 13;
            t.Foreground = Text;
            t.Background = InputBg;
            t.BorderBrush = InputBorder;
            t.BorderThickness = new Thickness(1);
            t.Padding = new Thickness(10, 7, 10, 7);
            t.Height = 36;
            t.VerticalContentAlignment = VerticalAlignment.Center;
            t.CaretBrush = Accent;
            t.SelectionBrush = WithAlpha(Accent, 0x66);
            t.FocusVisualStyle = null;
            return t;
        }

        public static Border Separator()
        {
            Border b = new Border();
            b.Background = CardBorder;
            b.Width = 1;
            b.Margin = new Thickness(0, 14, 0, 14);
            return b;
        }

        public static Border Hr()
        {
            Border b = new Border();
            b.Background = CardBorder;
            b.Height = 1;
            b.Margin = new Thickness(0, 6, 0, 6);
            return b;
        }

        public static BitmapImage LoadBitmap(string resourceName)
        {
            Assembly asm = Assembly.GetExecutingAssembly();
            using (Stream s = asm.GetManifestResourceStream(resourceName))
            {
                if (s == null) return null;
                BitmapImage img = new BitmapImage();
                img.BeginInit();
                img.StreamSource = s;
                img.CacheOption = BitmapCacheOption.OnLoad;
                img.EndInit();
                img.Freeze();
                return img;
            }
        }

        /// <summary>Load the largest frame of the embedded .ico as a WPF ImageSource.</summary>
        public static ImageSource LoadIconSource(string resourceName)
        {
            try
            {
                Assembly asm = Assembly.GetExecutingAssembly();
                using (Stream s = asm.GetManifestResourceStream(resourceName))
                {
                    if (s == null) return null;
                    BitmapDecoder decoder = BitmapDecoder.Create(s, BitmapCreateOptions.PreservePixelFormat, BitmapCacheOption.OnLoad);
                    ImageSource best = null;
                    int bestArea = 0;
                    for (int i = 0; i < decoder.Frames.Count; i++)
                    {
                        BitmapFrame frame = decoder.Frames[i];
                        int area = frame.PixelWidth * frame.PixelHeight;
                        if (area > bestArea)
                        {
                            bestArea = area;
                            best = frame;
                        }
                    }
                    if (best != null) best.Freeze();
                    return best;
                }
            }
            catch
            {
                return null;
            }
        }

        public static System.Drawing.Icon LoadIcon(string resourceName)
        {
            try
            {
                Assembly asm = Assembly.GetExecutingAssembly();
                using (Stream s = asm.GetManifestResourceStream(resourceName))
                {
                    if (s == null) return System.Drawing.SystemIcons.Application;
                    return new System.Drawing.Icon(s);
                }
            }
            catch
            {
                return System.Drawing.SystemIcons.Application;
            }
        }

        private static ControlTemplate SimpleTextTemplate()
        {
            FrameworkElementFactory presenter = new FrameworkElementFactory(typeof(ContentPresenter));
            presenter.SetValue(ContentPresenter.HorizontalAlignmentProperty, HorizontalAlignment.Left);
            presenter.SetValue(ContentPresenter.VerticalAlignmentProperty, VerticalAlignment.Center);
            ControlTemplate t = new ControlTemplate(typeof(Button));
            t.VisualTree = presenter;
            return t;
        }

        private static ControlTemplate ButtonTemplate(SolidColorBrush hover, SolidColorBrush pressed)
        {
            FrameworkElementFactory border = new FrameworkElementFactory(typeof(Border));
            border.Name = "bd";
            border.SetValue(Border.CornerRadiusProperty, new CornerRadius(8));
            border.SetValue(Border.BackgroundProperty, new TemplateBindingExtension(Control.BackgroundProperty));
            border.SetValue(Border.BorderBrushProperty, new TemplateBindingExtension(Control.BorderBrushProperty));
            border.SetValue(Border.BorderThicknessProperty, new TemplateBindingExtension(Control.BorderThicknessProperty));
            border.SetValue(Border.PaddingProperty, new TemplateBindingExtension(Control.PaddingProperty));

            FrameworkElementFactory presenter = new FrameworkElementFactory(typeof(ContentPresenter));
            presenter.SetValue(ContentPresenter.HorizontalAlignmentProperty, HorizontalAlignment.Center);
            presenter.SetValue(ContentPresenter.VerticalAlignmentProperty, VerticalAlignment.Center);
            border.AppendChild(presenter);

            ControlTemplate t = new ControlTemplate(typeof(Button));
            t.VisualTree = border;

            Trigger isOver = new Trigger();
            isOver.Property = UIElement.IsMouseOverProperty;
            isOver.Value = true;
            isOver.Setters.Add(new Setter(Border.BackgroundProperty, hover, "bd"));
            t.Triggers.Add(isOver);

            Trigger isPressed = new Trigger();
            isPressed.Property = ButtonBase.IsPressedProperty;
            isPressed.Value = true;
            isPressed.Setters.Add(new Setter(Border.BackgroundProperty, pressed, "bd"));
            t.Triggers.Add(isPressed);

            Trigger disabled = new Trigger();
            disabled.Property = UIElement.IsEnabledProperty;
            disabled.Value = false;
            disabled.Setters.Add(new Setter(UIElement.OpacityProperty, 0.80, "bd"));
            disabled.Setters.Add(new Setter(Border.BackgroundProperty, BtnBg, "bd"));
            t.Triggers.Add(disabled);

            return t;
        }

        private static ControlTemplate IconButtonTemplate(bool danger)
        {
            FrameworkElementFactory border = new FrameworkElementFactory(typeof(Border));
            border.Name = "bd";
            border.SetValue(Border.CornerRadiusProperty, new CornerRadius(6));
            border.SetValue(Border.BackgroundProperty, Brushes.Transparent);

            FrameworkElementFactory presenter = new FrameworkElementFactory(typeof(ContentPresenter));
            presenter.SetValue(ContentPresenter.HorizontalAlignmentProperty, HorizontalAlignment.Center);
            presenter.SetValue(ContentPresenter.VerticalAlignmentProperty, VerticalAlignment.Center);
            border.AppendChild(presenter);

            ControlTemplate t = new ControlTemplate(typeof(Button));
            t.VisualTree = border;

            Trigger isOver = new Trigger();
            isOver.Property = UIElement.IsMouseOverProperty;
            isOver.Value = true;
            isOver.Setters.Add(new Setter(Border.BackgroundProperty, danger ? B("#E81123") : WithAlpha(Text, 0x18), "bd"));
            if (danger)
            {
                isOver.Setters.Add(new Setter(Control.ForegroundProperty, White));
            }
            t.Triggers.Add(isOver);

            Trigger isPressed = new Trigger();
            isPressed.Property = ButtonBase.IsPressedProperty;
            isPressed.Value = true;
            isPressed.Setters.Add(new Setter(Border.BackgroundProperty, danger ? B("#B40E1B") : WithAlpha(Text, 0x10), "bd"));
            t.Triggers.Add(isPressed);

            return t;
        }

        private static ControlTemplate NavTemplate()
        {
            FrameworkElementFactory border = new FrameworkElementFactory(typeof(Border));
            border.Name = "bd";
            border.SetValue(Border.CornerRadiusProperty, new CornerRadius(8));
            border.SetValue(Border.BackgroundProperty, new TemplateBindingExtension(Control.BackgroundProperty));
            border.SetValue(Border.PaddingProperty, new TemplateBindingExtension(Control.PaddingProperty));

            FrameworkElementFactory presenter = new FrameworkElementFactory(typeof(ContentPresenter));
            presenter.SetValue(ContentPresenter.HorizontalAlignmentProperty, HorizontalAlignment.Left);
            presenter.SetValue(ContentPresenter.VerticalAlignmentProperty, VerticalAlignment.Center);
            border.AppendChild(presenter);

            ControlTemplate t = new ControlTemplate(typeof(Button));
            t.VisualTree = border;

            Trigger isOver = new Trigger();
            isOver.Property = UIElement.IsMouseOverProperty;
            isOver.Value = true;
            isOver.Setters.Add(new Setter(Border.BackgroundProperty, NavHover, "bd"));
            t.Triggers.Add(isOver);

            return t;
        }
    }
}
