using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using Microsoft.Win32;

namespace OpenStarCloud
{
    /// <summary>Detects the installed IE/MSHTML version and pins the WebBrowser emulation mode.</summary>
    internal static class IeHelper
    {
        private static int _major = -1;

        public static int Major
        {
            get
            {
                if (_major < 0) _major = DetectMajor();
                return _major;
            }
        }

        public static bool IsLegacy
        {
            get { return Major > 0 && Major < 9; }
        }

        private static int DetectMajor()
        {
            string[] keys = new string[]
            {
                @"HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Internet Explorer",
                @"HKEY_LOCAL_MACHINE\SOFTWARE\WOW6432Node\Microsoft\Internet Explorer"
            };
            string[] values = new string[] { "svcVersion", "Version" };
            for (int k = 0; k < keys.Length; k++)
            {
                for (int v = 0; v < values.Length; v++)
                {
                    try
                    {
                        object raw = Registry.GetValue(keys[k], values[v], null);
                        if (raw == null) continue;
                        string text = Convert.ToString(raw, CultureInfo.InvariantCulture);
                        int dot = text.IndexOf('.');
                        string head = dot > 0 ? text.Substring(0, dot) : text;
                        int major;
                        if (int.TryParse(head, out major) && major > 0) return major;
                    }
                    catch { }
                }
            }
            return 0;
        }

        /// <summary>
        /// Pin the embedded browser to IE7 mode (7000). The compat page is ES3 and relies on
        /// legacy Trident behaviour; newer emulation modes remove APIs that old pages expect.
        /// </summary>
        public static void ConfigureEmulation()
        {
            try
            {
                string exeName = Path.GetFileName(AppPaths.ExePath);
                using (RegistryKey key = Registry.CurrentUser.CreateSubKey(
                    @"Software\Microsoft\Internet Explorer\Main\FeatureControl\FEATURE_BROWSER_EMULATION"))
                {
                    if (key != null)
                    {
                        key.SetValue(exeName, 7000, RegistryValueKind.DWord);
                        Logger.Info("WebBrowser 兼容模式已设置（7000），系统 IE 版本：" + Major);
                    }
                }
            }
            catch (Exception ex)
            {
                Logger.Warn("设置 IE 兼容模式失败：" + ex.Message);
            }
        }

        public static string Describe()
        {
            int major = Major;
            if (major <= 0) return "未知";
            return "IE " + major + (major < 9 ? "（兼容模式）" : "");
        }
    }
}
