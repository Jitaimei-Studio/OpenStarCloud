using System;
using System.IO;
using System.Text;

namespace OpenStarCloud.Legacy
{
    internal static class Logger
    {
        private static readonly object Sync = new object();

        public static string LogFile
        {
            get { return Path.Combine(Settings.Dir, "legacy.log"); }
        }

        public static void Info(string message)
        {
            Write("INFO", message);
        }

        public static void Warn(string message)
        {
            Write("WARN", message);
        }

        public static void Error(string message)
        {
            Write("ERROR", message);
        }

        private static void Write(string level, string message)
        {
            try
            {
                Directory.CreateDirectory(Settings.Dir);
                string line = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " [" + level + "] " + message + Environment.NewLine;
                lock (Sync)
                {
                    File.AppendAllText(LogFile, line, new UTF8Encoding(false));
                }
            }
            catch
            {
            }
        }
    }
}
