using System;
using System.Collections.Generic;
using System.IO;
using System.Text;

namespace OpenStarCloud
{
    /// <summary>Creates/merges data\config.json for the bundled OpenList backend.</summary>
    internal static class ConfigBuilder
    {
        public const int DefaultPort = 9180;
        private static readonly UTF8Encoding Utf8 = new UTF8Encoding(false);

        public static int ReadConfiguredPort()
        {
            try
            {
                if (!File.Exists(AppPaths.ConfigFile)) return DefaultPort;
                Dictionary<string, object> root = Json.Parse(File.ReadAllText(AppPaths.ConfigFile, Encoding.UTF8)) as Dictionary<string, object>;
                if (root == null) return DefaultPort;
                Dictionary<string, object> scheme = Json.GetDict(root, "scheme");
                int port = Json.GetInt(scheme, "http_port", DefaultPort);
                if (port < 1 || port > 65535) return DefaultPort;
                return port;
            }
            catch
            {
                return DefaultPort;
            }
        }

        /// <summary>Write the required fields, preserving any settings the user already changed.</summary>
        public static void Write(int port)
        {
            AppPaths.Ensure();
            Dictionary<string, object> root = null;
            try
            {
                if (File.Exists(AppPaths.ConfigFile))
                {
                    root = Json.Parse(File.ReadAllText(AppPaths.ConfigFile, Encoding.UTF8)) as Dictionary<string, object>;
                }
            }
            catch (Exception ex)
            {
                Logger.Warn("config.json 解析失败，将重新生成：" + ex.Message);
            }
            if (root == null) root = new Dictionary<string, object>();

            Dictionary<string, object> scheme = Json.GetDict(root, "scheme");
            if (scheme.Count == 0) Json.Set(root, "scheme", scheme);
            Json.Set(scheme, "address", "0.0.0.0");
            Json.Set(scheme, "http_port", port);
            Json.Set(scheme, "https_port", -1);

            Dictionary<string, object> database = Json.GetDict(root, "database");
            if (database.Count == 0) Json.Set(root, "database", database);
            Json.Set(database, "type", "sqlite3");
            Json.Set(database, "db_file", Path.Combine(AppPaths.DataDir, "data.db"));
            Json.Set(database, "table_prefix", "x_");

            Dictionary<string, object> log = Json.GetDict(root, "log");
            if (log.Count == 0) Json.Set(root, "log", log);
            Json.Set(log, "enable", true);
            Json.Set(log, "name", AppPaths.OpenListLog);

            Json.Set(root, "dist_dir", AppPaths.WebDir);
            Json.Set(root, "temp_dir", Path.Combine(AppPaths.DataDir, "temp"));
            Json.Set(root, "guest_permission", 5376);   // WebDAV read + FTP read + read archives
            Json.Set(root, "guest_disabled", false);
            if (!root.ContainsKey("max_concurrency")) Json.Set(root, "max_concurrency", 32);

            string json = Json.Pretty(root);
            File.WriteAllText(AppPaths.ConfigFile, json, Utf8);
            Logger.Info("配置已写入：" + AppPaths.ConfigFile + "（端口 " + port + "）");
        }

        public static void SetPort(int port)
        {
            Write(port);
        }
    }
}
