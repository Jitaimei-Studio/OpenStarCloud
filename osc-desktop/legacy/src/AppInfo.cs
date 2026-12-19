using System;
using System.Diagnostics;
using System.Windows.Forms;

namespace OpenStarCloud.Legacy
{
    /// <summary>Product constants for the legacy (Windows 2000+) shell.</summary>
    internal static class AppInfo
    {
        public const string ProductName = "OpenStarCloud Legacy";
        public const string WindowTitle = "OpenStarCloud Legacy";
        public const string ClientVersion = GeneratedVersion.ClientVersion;
        public const int VersionCode = GeneratedVersion.VersionCode;
        public const string AdminUser = "admin";
        public const string AdminPassword = "admin123";
        public const string SiteTitle = "OpenStarCloud";

        public static string ExeDir
        {
            get { return AppDomain.CurrentDomain.BaseDirectory; }
        }

        public static string ExePath
        {
            get
            {
                try
                {
                    return Process.GetCurrentProcess().MainModule.FileName;
                }
                catch
                {
                    try { return Application.ExecutablePath; }
                    catch { return System.IO.Path.Combine(ExeDir, "OpenStarCloudLegacy.exe"); }
                }
            }
        }

        public static string BackendExePath
        {
            get { return System.IO.Path.Combine(System.IO.Path.Combine(ExeDir, "backend"), "openlist.exe"); }
        }

        public static string WebDir
        {
            get { return System.IO.Path.Combine(ExeDir, "web"); }
        }
    }
}
