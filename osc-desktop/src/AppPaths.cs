using System;
using System.IO;

namespace OpenStarCloud
{
    /// <summary>All on-disk locations used by the desktop shell.</summary>
    internal static class AppPaths
    {
        public static readonly string BaseDir = ResolveBaseDir();

        public static readonly string DataDir = Path.Combine(BaseDir, "data");
        public static readonly string WebDir = Path.Combine(BaseDir, "web");
        public static readonly string FilesDir = Path.Combine(BaseDir, "files");
        public static readonly string LogsDir = Path.Combine(BaseDir, "logs");
        public static readonly string UpdatesDir = Path.Combine(BaseDir, "updates");
        public static readonly string AppLog = Path.Combine(LogsDir, "app.log");
        public static readonly string OpenListLog = Path.Combine(LogsDir, "openlist.log");
        public static readonly string ConfigFile = Path.Combine(DataDir, "config.json");
        public static readonly string PidFile = Path.Combine(DataDir, "backend.pid");
        public static readonly string AdminPasswordFile = Path.Combine(DataDir, "admin-password.txt");
        public static readonly string UpdateStateFile = Path.Combine(DataDir, "update-state.json");
        public static readonly string InitMarker = Path.Combine(DataDir, ".osc_initialized");

        public static string AppDir
        {
            get { return AppDomain.CurrentDomain.BaseDirectory; }
        }

        /// <summary>
        /// Default root is %LOCALAPPDATA%\OpenStarCloud. OPENSTARCLOUD_HOME overrides it
        /// (portable/testing use); normal installs never set it.
        /// </summary>
        private static string ResolveBaseDir()
        {
            try
            {
                string custom = Environment.GetEnvironmentVariable("OPENSTARCLOUD_HOME");
                if (!string.IsNullOrEmpty(custom))
                {
                    return Path.GetFullPath(custom);
                }
            }
            catch { }
            return Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "OpenStarCloud");
        }

        public static string ExePath
        {
            get
            {
                try
                {
                    return System.Diagnostics.Process.GetCurrentProcess().MainModule.FileName;
                }
                catch
                {
                    return Path.Combine(AppDir, "OpenStarCloud.exe");
                }
            }
        }

        public static bool IsXp
        {
            get { return Environment.OSVersion.Version.Major == 5; }
        }

        public static bool Is64BitOs
        {
            get
            {
                try { return Environment.Is64BitOperatingSystem; }
                catch { return IntPtr.Size == 8; }
            }
        }

        /// <summary>Locate the bundled OpenList backend, preferring the architecture folder.</summary>
        public static string BackendExe
        {
            get
            {
                string[] candidates;
                if (Is64BitOs)
                {
                    candidates = new string[]
                    {
                        Path.Combine(AppDir, "backend", "bin", "openlist.exe"),
                        Path.Combine(AppDir, "backend", "openlist.exe"),
                        Path.Combine(AppDir, "backend", "amd64", "openlist.exe"),
                        Path.Combine(AppDir, "backend", "openlist-amd64.exe"),
                        Path.Combine(AppDir, "openlist.exe")
                    };
                }
                else
                {
                    candidates = new string[]
                    {
                        Path.Combine(AppDir, "backend", "bin", "openlist.exe"),
                        Path.Combine(AppDir, "backend", "openlist.exe"),
                        Path.Combine(AppDir, "backend", "386", "openlist.exe"),
                        Path.Combine(AppDir, "backend", "openlist-386.exe"),
                        Path.Combine(AppDir, "openlist.exe")
                    };
                }
                for (int i = 0; i < candidates.Length; i++)
                {
                    if (File.Exists(candidates[i])) return candidates[i];
                }
                return candidates[0];
            }
        }

        public static void Ensure()
        {
            Directory.CreateDirectory(BaseDir);
            Directory.CreateDirectory(DataDir);
            Directory.CreateDirectory(LogsDir);
            Directory.CreateDirectory(FilesDir);
            Directory.CreateDirectory(UpdatesDir);
        }

        public static void OpenInExplorer(string path)
        {
            try
            {
                System.Diagnostics.Process.Start("explorer.exe", "\"" + path + "\"");
            }
            catch (Exception ex)
            {
                Logger.Warn("无法打开目录 " + path + "：" + ex.Message);
            }
        }
    }
}
