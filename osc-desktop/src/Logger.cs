using System;
using System.IO;
using System.Text;

namespace OpenStarCloud
{
    /// <summary>Thread-safe file logger (logs\app.log, rotated once at 4 MB).</summary>
    internal static class Logger
    {
        private static readonly object Sync = new object();
        private static readonly UTF8Encoding Utf8 = new UTF8Encoding(false);
        private const long MaxBytes = 4L * 1024 * 1024;

        public static void Init()
        {
            try
            {
                Directory.CreateDirectory(AppPaths.LogsDir);
            }
            catch { }
        }

        public static void Info(string message) { Write("INFO", message); }
        public static void Warn(string message) { Write("WARN", message); }
        public static void Error(string message) { Write("ERROR", message); }
        public static void Backend(string message) { Write("BACKEND", message); }

        public static void Write(string level, string message)
        {
            string line = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss.fff") + " [" + level + "] " + message;
            lock (Sync)
            {
                try
                {
                    Directory.CreateDirectory(AppPaths.LogsDir);
                    FileInfo fi = new FileInfo(AppPaths.AppLog);
                    if (fi.Exists && fi.Length > MaxBytes)
                    {
                        string backup = AppPaths.AppLog + ".1";
                        try { if (File.Exists(backup)) File.Delete(backup); } catch { }
                        try { File.Move(AppPaths.AppLog, backup); } catch { }
                    }
                    File.AppendAllText(AppPaths.AppLog, line + Environment.NewLine, Utf8);
                }
                catch { }
            }
        }
    }
}
