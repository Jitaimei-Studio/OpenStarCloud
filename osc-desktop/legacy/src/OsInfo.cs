using System;
using System.Globalization;
using System.Runtime.InteropServices;

namespace OpenStarCloud.Legacy
{
    /// <summary>
    /// Windows version detection.
    /// Win7 (6.1) and newer get the bundled 386 backend (local mode);
    /// Windows 2000 / XP / Vista only get the shell mode (open a remote server
    /// in the system browser), because the Go backend cannot run there.
    /// OSC_LEGACY_FAKE_OS=major.minor.build overrides detection for tests.
    /// </summary>
    internal static class OsInfo
    {
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct OSVERSIONINFOEX
        {
            public int dwOSVersionInfoSize;
            public int dwMajorVersion;
            public int dwMinorVersion;
            public int dwBuildNumber;
            public int dwPlatformId;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)]
            public string szCSDVersion;
            public short wServicePackMajor;
            public short wServicePackMinor;
            public short wSuiteMask;
            public byte wProductType;
            public byte wReserved;
        }

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool GetVersionExW(ref OSVERSIONINFOEX info);

        [DllImport("ntdll.dll", CharSet = CharSet.Unicode)]
        private static extern int RtlGetVersion(ref OSVERSIONINFOEX info);

        [DllImport("kernel32.dll")]
        private static extern ushort GetUserDefaultUILanguage();

        private static bool _loaded;
        private static bool _fake;
        private static int _major;
        private static int _minor;
        private static int _build;
        private static string _csd = "";

        public static int Major { get { Ensure(); return _major; } }
        public static int Minor { get { Ensure(); return _minor; } }
        public static int Build { get { Ensure(); return _build; } }
        public static bool IsFake { get { Ensure(); return _fake; } }

        public static string VersionText
        {
            get { Ensure(); return _major + "." + _minor + "." + _build; }
        }

        public static string ServicePack
        {
            get { Ensure(); return _csd; }
        }

        public static bool IsWin2000
        {
            get { Ensure(); return _major == 5 && _minor == 0; }
        }

        /// <summary>True for 2000/XP/Vista: no Go backend, use the bundled legacy backend.</summary>
        public static bool IsLegacyShell
        {
            get { Ensure(); return !(_major > 6 || (_major == 6 && _minor >= 1)); }
        }

        public static bool IsLegacyBackend
        {
            get { return IsLegacyShell; }
        }

        public static bool AtLeastXp
        {
            get { Ensure(); return _major > 5 || (_major == 5 && _minor >= 1); }
        }

        public static string DisplayName
        {
            get
            {
                Ensure();
                if (_major == 5 && _minor == 0) return "Windows 2000";
                if (_major == 5 && _minor == 1) return "Windows XP";
                if (_major == 5 && _minor == 2) return "Windows Server 2003";
                if (_major == 6 && _minor == 0) return "Windows Vista";
                if (_major == 6 && _minor == 1) return "Windows 7";
                if (_major == 6 && _minor == 2) return "Windows 8";
                if (_major == 6 && _minor == 3) return "Windows 8.1";
                if (_major >= 10) return "Windows 10/11";
                return "Windows " + _major + "." + _minor;
            }
        }

        /// <summary>System UI language id; 0 when the API is unavailable.</summary>
        public static int UiLanguage
        {
            get
            {
                try { return GetUserDefaultUILanguage(); }
                catch { return 0; }
            }
        }

        private static void Ensure()
        {
            if (_loaded) return;
            _loaded = true;

            string fake = Environment.GetEnvironmentVariable("OSC_LEGACY_FAKE_OS");
            if (!string.IsNullOrEmpty(fake))
            {
                string[] parts = fake.Split('.');
                if (parts.Length >= 2)
                {
                    int major;
                    int minor;
                    int build = 0;
                    if (int.TryParse(parts[0], NumberStyles.Integer, CultureInfo.InvariantCulture, out major)
                        && int.TryParse(parts[1], NumberStyles.Integer, CultureInfo.InvariantCulture, out minor))
                    {
                        if (parts.Length >= 3)
                            int.TryParse(parts[2], NumberStyles.Integer, CultureInfo.InvariantCulture, out build);
                        _major = major;
                        _minor = minor;
                        _build = build;
                        _fake = true;
                        _csd = "fake";
                        return;
                    }
                }
            }

            OSVERSIONINFOEX info = new OSVERSIONINFOEX();
            info.dwOSVersionInfoSize = Marshal.SizeOf(typeof(OSVERSIONINFOEX));
            bool ok = false;
            try { ok = RtlGetVersion(ref info) == 0; }
            catch { ok = false; }
            if (!ok)
            {
                info = new OSVERSIONINFOEX();
                info.dwOSVersionInfoSize = Marshal.SizeOf(typeof(OSVERSIONINFOEX));
                try { ok = GetVersionExW(ref info); }
                catch { ok = false; }
            }

            if (ok && info.dwMajorVersion > 0)
            {
                _major = info.dwMajorVersion;
                _minor = info.dwMinorVersion;
                _build = info.dwBuildNumber;
                _csd = info.szCSDVersion == null ? "" : info.szCSDVersion;
            }
            else
            {
                Version v = Environment.OSVersion.Version;
                _major = v.Major;
                _minor = v.Minor;
                _build = v.Build;
                _csd = "";
            }
        }
    }
}
