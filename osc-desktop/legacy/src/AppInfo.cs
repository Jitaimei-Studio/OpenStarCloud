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

        /// <summary>
        /// Site announcement shown on the left of the web UI. Written only on first run or
        /// while the stored announcement is still the OpenList default (see Backends.cs).
        /// </summary>
        public const string SiteAnnouncement =
            "欢迎使用 OpenStarCloud：开源、轻量的文件列表与网盘前端，兼容旧浏览器与老设备，可挂载本地目录、WebDAV、S3 等存储。\r\n" +
            "Welcome to OpenStarCloud — an open-source, lightweight file-list and cloud-drive front end " +
            "that keeps working on old browsers and old devices. Mount local folders, WebDAV or S3 " +
            "storage and browse or upload from any browser.";

        /// <summary>Prefix of the stock OpenList announcement; used to detect "not customised yet".</summary>
        public const string OpenListDefaultAnnouncement = "Welcome to the OpenList project";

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
