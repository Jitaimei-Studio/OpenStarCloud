using System;
using System.Collections.Generic;
using System.IO;
using System.Text;

namespace OpenStarCloud.Legacy
{
    /// <summary>Per-user settings stored in %APPDATA%\OpenStarCloud-Legacy\settings.ini.</summary>
    internal sealed class Settings
    {
        public const int DefaultPort = 9178;

        public int Port = DefaultPort;
        public string DataDir = "";
        public bool AutoStart = false;
        public string Language = Strings.Auto;
        public string RemoteUrl = "http://127.0.0.1:9178";
        public string AdminPassword = "admin123";
        public long UpdatePromptTicks;
        public int UpdatePromptCode;
        public long UpdateCheckTicks;

        public static string Dir
        {
            get
            {
                string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
                if (string.IsNullOrEmpty(appData))
                    appData = AppInfo.ExeDir;
                return Path.Combine(appData, "OpenStarCloud-Legacy");
            }
        }

        public static string FilePath
        {
            get { return Path.Combine(Dir, "settings.ini"); }
        }

        public static string DefaultDataDir
        {
            get
            {
                string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                if (string.IsNullOrEmpty(local))
                    local = AppInfo.ExeDir;
                return Path.Combine(Path.Combine(local, "OpenStarCloud-Legacy"), "data");
            }
        }

        public string EffectiveDataDir
        {
            get { return string.IsNullOrEmpty(DataDir) ? DefaultDataDir : DataDir; }
        }

        public static Settings Load()
        {
            Settings s = new Settings();
            try
            {
                if (!File.Exists(FilePath)) return s;
                string[] lines = File.ReadAllLines(FilePath, Encoding.UTF8);
                for (int i = 0; i < lines.Length; i++)
                {
                    string line = lines[i].Trim();
                    if (line.Length == 0 || line[0] == '#' || line[0] == ';') continue;
                    int eq = line.IndexOf('=');
                    if (eq <= 0) continue;
                    string key = line.Substring(0, eq).Trim().ToLowerInvariant();
                    string value = line.Substring(eq + 1).Trim();
                    if (key == "port")
                    {
                        int port;
                        if (int.TryParse(value, out port) && port >= 1 && port <= 65535) s.Port = port;
                    }
                    else if (key == "datadir") s.DataDir = value;
                    else if (key == "autostart") s.AutoStart = (value == "1" || value.ToLowerInvariant() == "true");
                    else if (key == "language")
                    {
                        if (value == Strings.Chinese || value == Strings.English || value == Strings.Auto)
                            s.Language = value;
                    }
                    else if (key == "remoteurl")
                    {
                        if (value.Length > 0) s.RemoteUrl = value;
                    }
                    else if (key == "adminpassword")
                    {
                        if (value.Length > 0) s.AdminPassword = value;
                    }
                    else if (key == "updpromptticks")
                    {
                        long ticks;
                        if (long.TryParse(value, out ticks)) s.UpdatePromptTicks = ticks;
                    }
                    else if (key == "updpromptcode")
                    {
                        int code;
                        if (int.TryParse(value, out code)) s.UpdatePromptCode = code;
                    }
                    else if (key == "updcheckticks")
                    {
                        long ticks;
                        if (long.TryParse(value, out ticks)) s.UpdateCheckTicks = ticks;
                    }
                }
            }
            catch (Exception ex)
            {
                Logger.Error("读取设置失败：" + ex.Message);
            }
            return s;
        }

        public void Save()
        {
            try
            {
                Directory.CreateDirectory(Dir);
                StringBuilder sb = new StringBuilder();
                sb.AppendLine("# OpenStarCloud Legacy settings");
                sb.AppendLine("port=" + Port);
                sb.AppendLine("datadir=" + DataDir);
                sb.AppendLine("autostart=" + (AutoStart ? "1" : "0"));
                sb.AppendLine("language=" + Language);
                sb.AppendLine("remoteurl=" + RemoteUrl);
                sb.AppendLine("adminpassword=" + AdminPassword);
                sb.AppendLine("updpromptticks=" + UpdatePromptTicks);
                sb.AppendLine("updpromptcode=" + UpdatePromptCode);
                sb.AppendLine("updcheckticks=" + UpdateCheckTicks);
                File.WriteAllText(FilePath, sb.ToString(), new UTF8Encoding(false));
            }
            catch (Exception ex)
            {
                Logger.Error("保存设置失败：" + ex.Message);
            }
        }
    }
}
