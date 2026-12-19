using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using Microsoft.Win32;

namespace OpenStarCloud
{
    /// <summary>Appearance mode and Windows theme following.</summary>
    internal static class Theme
    {
        public const string Auto = "auto";
        public const string Light = "light";
        public const string Dark = "dark";

        private static bool _loaded;
        private static string _mode = Auto;
        private static bool _isLight;
        private static bool _hooked;

        public static event EventHandler Changed;

        public static string Mode
        {
            get { Ensure(); return _mode; }
        }

        public static bool IsLight
        {
            get { Ensure(); return _isLight; }
        }

        public static void Ensure()
        {
            if (_loaded) return;
            _loaded = true;
            _mode = LoadMode();
            _isLight = Resolve(_mode);
            Ui.SetLight(_isLight);
            Hook();
        }

        public static void SetMode(string mode)
        {
            Ensure();
            _mode = Normalize(mode);
            SaveMode(_mode);
            Apply();
        }

        private static void Apply()
        {
            bool next = Resolve(_mode);
            if (next == _isLight) return;
            _isLight = next;
            Ui.SetLight(_isLight);
            EventHandler h = Changed;
            if (h != null) h(null, EventArgs.Empty);
        }

        private static void Hook()
        {
            if (_hooked) return;
            _hooked = true;
            try { SystemEvents.UserPreferenceChanged += SystemEvents_UserPreferenceChanged; }
            catch { }
        }

        private static void SystemEvents_UserPreferenceChanged(object sender, UserPreferenceChangedEventArgs e)
        {
            if (_mode == Auto) Apply();
        }

        private static bool Resolve(string mode)
        {
            if (mode == Light) return true;
            if (mode == Dark) return false;
            try
            {
                using (RegistryKey k = Registry.CurrentUser.OpenSubKey(
                    @"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize"))
                {
                    if (k != null)
                    {
                        object v = k.GetValue("AppsUseLightTheme");
                        if (v is int) return ((int)v) != 0;
                    }
                }
            }
            catch { }
            return false;
        }

        private static string Normalize(string mode)
        {
            if (string.Equals(mode, Light, StringComparison.OrdinalIgnoreCase)) return Light;
            if (string.Equals(mode, Dark, StringComparison.OrdinalIgnoreCase)) return Dark;
            return Auto;
        }

        private static string FilePath
        {
            get { return Path.Combine(AppPaths.DataDir, "theme-settings.json"); }
        }

        private static string LoadMode()
        {
            try
            {
                if (!File.Exists(FilePath)) return Auto;
                Dictionary<string, object> d = Json.Dict(Json.Parse(File.ReadAllText(FilePath, Encoding.UTF8)));
                return Normalize(Json.GetString(d, "mode", Auto));
            }
            catch { return Auto; }
        }

        private static void SaveMode(string mode)
        {
            try
            {
                AppPaths.Ensure();
                File.WriteAllText(FilePath,
                    "{\r\n  \"mode\": \"" + mode + "\"\r\n}\r\n",
                    new UTF8Encoding(false));
            }
            catch { }
        }
    }
}
