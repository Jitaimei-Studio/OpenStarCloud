using System;
using System.Drawing;
using System.IO;
using System.Reflection;

namespace OpenStarCloud.Legacy
{
    internal static class AppIcon
    {
        private static Icon _icon;
        private static Image _brand;

        public static Icon Get()
        {
            if (_icon != null) return _icon;
            try
            {
                Assembly assembly = Assembly.GetExecutingAssembly();
                using (Stream stream = assembly.GetManifestResourceStream("OpenStarCloud.Legacy.app.ico"))
                {
                    if (stream != null) _icon = new Icon(stream);
                }
            }
            catch
            {
                _icon = null;
            }
            if (_icon == null) _icon = SystemIcons.Application;
            return _icon;
        }

        /// <summary>Brand mark (PNG). The 0.1.x app.ico uses a PNG-compressed frame that .NET 2.0 cannot decode.</summary>
        public static Image Brand
        {
            get
            {
                if (_brand != null) return _brand;
                try
                {
                    Assembly assembly = Assembly.GetExecutingAssembly();
                    using (Stream stream = assembly.GetManifestResourceStream("OpenStarCloud.Legacy.brand.png"))
                    {
                        if (stream != null) _brand = Image.FromStream(stream);
                    }
                }
                catch
                {
                    _brand = null;
                }
                return _brand;
            }
        }
    }
}
