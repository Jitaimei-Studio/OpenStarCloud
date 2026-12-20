using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;

namespace OpenStarCloud.Legacy
{
    /// <summary>
    /// Backend process owner. Windows 7+ launches the bundled Go openlist.exe;
    /// Windows 2000/XP/Vista launches the bundled Python 2.6 legacy backend.
    /// </summary>
    internal sealed class BackendHost
    {
        public const string StateStopped = "stopped";
        public const string StateStarting = "starting";
        public const string StateRunning = "running";
        public const string StateError = "error";

        private readonly object _sync = new object();
        private readonly bool _legacy;
        private Process _proc;
        private int _port;
        private string _dataDir = "";
        private string _state = StateStopped;
        private string _error = "";
        private bool _stopRequested;
        private string _adminPassword = AppInfo.AdminPassword;

        public event EventHandler Changed;

        public string AdminPassword
        {
            get { lock (_sync) return _adminPassword; }
        }

        public BackendHost(bool legacy)
        {
            _legacy = legacy;
        }

        public bool IsLegacy
        {
            get { return _legacy; }
        }

        public string State
        {
            get { lock (_sync) return _state; }
        }

        public string Error
        {
            get { lock (_sync) return _error; }
        }

        public int Port
        {
            get { lock (_sync) return _port; }
        }

        public string DataDir
        {
            get { lock (_sync) return _dataDir; }
        }

        public string Url
        {
            get
            {
                lock (_sync)
                {
                    if (_port <= 0) return "";
                    return "http://127.0.0.1:" + _port;
                }
            }
        }

        public string Version
        {
            get
            {
                if (_legacy) return BuildInfo.Legacy;
                return "v" + BuildInfo.Backend + " / Web v" + BuildInfo.Web;
            }
        }

        public int MemoryMb
        {
            get
            {
                Process p;
                lock (_sync) p = _proc;
                if (p == null) return 0;
                try
                {
                    p.Refresh();
                    return (int)(p.WorkingSet64 / (1024 * 1024));
                }
                catch
                {
                    return 0;
                }
            }
        }

        public void Start(int port, string dataDir)
        {
            lock (_sync)
            {
                if (_state == StateStarting) return;
                if (_state == StateRunning && _port == port && _dataDir == dataDir) return;
            }

            Stop();
            lock (_sync) { _stopRequested = false; }

            int p = port;
            string dir = dataDir;
            Thread thread = new Thread(delegate() { BeginStart(p, dir); });
            thread.IsBackground = true;
            thread.Name = "osc-legacy-backend";
            thread.Start();
        }

        public void Stop()
        {
            Process proc;
            lock (_sync)
            {
                _stopRequested = true;
                proc = _proc;
                _proc = null;
            }

            if (proc != null)
            {
                try
                {
                    if (!proc.HasExited)
                    {
                        proc.Kill();
                        proc.WaitForExit(5000);
                    }
                }
                catch (Exception ex)
                {
                    Logger.Warn("停止后端时出错：" + ex.Message);
                }
                try { proc.Dispose(); }
                catch { }
            }

            lock (_sync)
            {
                _port = 0;
                _dataDir = "";
            }
            SetState(StateStopped, "");
        }

        private void BeginStart(int port, string dataDir)
        {
            SetState(StateStarting, "");
            Logger.Info("启动" + (_legacy ? " legacy" : " Go") + " 后端：port=" + port + " data=" + dataDir);

            Process proc = null;
            try
            {
                Directory.CreateDirectory(dataDir);
                Directory.CreateDirectory(Path.Combine(dataDir, "temp"));

                string exe;
                string args;
                string workDir = AppInfo.ExeDir;
                if (_legacy)
                {
                    PrepareLegacyConfig(port, dataDir);
                    BuildLegacyCommand(port, out exe, out args, out workDir);
                }
                else
                {
                    WriteGoConfig(port, dataDir);
                    exe = AppInfo.BackendExePath;
                    args = "server --data \"" + dataDir + "\" --log-std";
                    if (!File.Exists(exe))
                        throw new Exception(Strings.T("error.backendMissing") + exe);
                }

                if (NetUtil.PortOpen("127.0.0.1", port, 300))
                    throw new Exception(Strings.Format("error.portBusy", port));

                ProcessStartInfo psi = new ProcessStartInfo(exe);
                psi.Arguments = args;
                psi.WorkingDirectory = workDir;
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                psi.WindowStyle = ProcessWindowStyle.Hidden;

                proc = Process.Start(psi);
                lock (_sync)
                {
                    _proc = proc;
                    _port = port;
                    _dataDir = dataDir;
                }

                if (_legacy)
                {
                    int actualPort = WaitLegacyListening(proc, port, 60000);
                    if (actualPort <= 0)
                    {
                        if (proc.HasExited)
                            throw new Exception(Strings.Format("error.backendExit", proc.ExitCode));
                        throw new Exception(Strings.T("error.backendTimeout"));
                    }
                    lock (_sync) { _port = actualPort; }
                }
                else if (!WaitUntilListening(proc, port, 60000))
                {
                    if (proc.HasExited)
                        throw new Exception(Strings.Format("error.backendExit", proc.ExitCode));
                    throw new Exception(Strings.T("error.backendTimeout"));
                }

                if (!_legacy) InitializeAdmin(port);
                SetState(StateRunning, "");
                Logger.Info("后端已就绪：http://127.0.0.1:" + port);
            }
            catch (Exception ex)
            {
                Logger.Error("后端启动失败：" + ex.Message);
                try
                {
                    if (proc != null && !proc.HasExited) proc.Kill();
                }
                catch { }
                try
                {
                    if (proc != null) proc.Dispose();
                }
                catch { }
                lock (_sync) { _proc = null; }

                bool requested;
                lock (_sync) requested = _stopRequested;
                if (!requested) SetState(StateError, ex.Message);
            }
        }

        private static void BuildLegacyCommand(int port, out string exe, out string args, out string workDir)
        {
            string legacyDir = Path.Combine(Path.Combine(AppInfo.ExeDir, "backend"), "legacy");
            workDir = legacyDir;

            string runtime = Path.Combine(Path.Combine(legacyDir, "runtime"), "python.exe");
            string server = Path.Combine(legacyDir, "osc_server.py");
            if (File.Exists(runtime) && File.Exists(server))
            {
                exe = runtime;
                args = "\"osc_server.py\" --port " + port + " --web \"" + AppInfo.WebDir + "\"";
                return;
            }

            string[] native = new string[]
            {
                Path.Combine(legacyDir, "osc-legacy.exe"),
                Path.Combine(legacyDir, "openlist-legacy.exe"),
                Path.Combine(legacyDir, "backend.exe")
            };
            for (int i = 0; i < native.Length; i++)
            {
                if (File.Exists(native[i]))
                {
                    exe = native[i];
                    args = "--port " + port + " --web \"" + AppInfo.WebDir + "\"";
                    return;
                }
            }

            string script = Path.Combine(legacyDir, "server.py");
            string python = Path.Combine(Path.Combine(AppInfo.ExeDir, "python"), "python.exe");
            if (File.Exists(script) && File.Exists(python))
            {
                exe = python;
                args = "\"" + script + "\" --port " + port + " --web \"" + AppInfo.WebDir + "\"";
                workDir = AppInfo.ExeDir;
                return;
            }

            string cmd = Path.Combine(legacyDir, "start.cmd");
            if (File.Exists(cmd))
            {
                exe = cmd;
                args = "";
                return;
            }

            throw new Exception(Strings.T("error.legacyMissing") + legacyDir);
        }

        /// <summary>Write port/roots/web/password before each legacy start; the server writes the effective port back.</summary>
        private static void PrepareLegacyConfig(int port, string dataDir)
        {
            string legacyDir = Path.Combine(Path.Combine(AppInfo.ExeDir, "backend"), "legacy");
            string cfgPath = Path.Combine(legacyDir, "config.json");
            string filesDir = Path.Combine(dataDir, "files");
            Directory.CreateDirectory(filesDir);

            Dictionary<string, object> cfg = null;
            try
            {
                if (File.Exists(cfgPath))
                    cfg = Json.Parse(File.ReadAllText(cfgPath, Encoding.UTF8)) as Dictionary<string, object>;
            }
            catch (Exception ex)
            {
                Logger.Warn("legacy config.json 解析失败，将重建：" + ex.Message);
            }
            if (cfg == null) cfg = new Dictionary<string, object>();

            cfg["port"] = port;
            cfg["host"] = "0.0.0.0";
            cfg["roots"] = new object[] { filesDir };
            cfg["web_dir"] = AppInfo.WebDir;
            cfg["admin_user"] = "admin";
            cfg["admin_password"] = "admin123";
            cfg["log_file"] = Path.Combine(dataDir, "legacy-server.log");
            cfg["site_title"] = AppInfo.SiteTitle;

            // 公告：仅在缺失或仍是 OpenList 默认文案时写入，保留用户自定义内容。
            string announcement = Json.GetString(cfg, "announcement", "");
            if (announcement.Trim().Length == 0
                || announcement.IndexOf(AppInfo.OpenListDefaultAnnouncement, StringComparison.OrdinalIgnoreCase) >= 0)
            {
                cfg["announcement"] = AppInfo.SiteAnnouncement;
            }
            File.WriteAllText(cfgPath, Json.Stringify(cfg), new UTF8Encoding(false));
        }

        private int WaitLegacyListening(Process proc, int fallbackPort, int timeoutMs)
        {
            string legacyDir = Path.Combine(Path.Combine(AppInfo.ExeDir, "backend"), "legacy");
            string cfgPath = Path.Combine(legacyDir, "config.json");
            DateTime deadline = DateTime.Now.AddMilliseconds(timeoutMs);
            int port = fallbackPort;

            while (DateTime.Now < deadline)
            {
                if (proc.HasExited) return 0;
                try
                {
                    if (File.Exists(cfgPath))
                    {
                        Dictionary<string, object> cfg = Json.Parse(File.ReadAllText(cfgPath, Encoding.UTF8)) as Dictionary<string, object>;
                        int actual = Json.GetInt(cfg, "port", port);
                        if (actual > 0) port = actual;
                    }
                }
                catch { }
                if (NetUtil.PortOpen("127.0.0.1", port, 400)) return port;
                Thread.Sleep(400);
            }
            return 0;
        }

        private bool WaitUntilListening(Process proc, int port, int timeoutMs)
        {
            DateTime deadline = DateTime.Now.AddMilliseconds(timeoutMs);
            while (DateTime.Now < deadline)
            {
                if (proc.HasExited) return false;
                if (NetUtil.PortOpen("127.0.0.1", port, 500)) return true;
                Thread.Sleep(400);
            }
            return false;
        }

        private void InitializeAdmin(int port)
        {
            string baseUrl = "http://127.0.0.1:" + port;
            string[] passwords = new string[] { AppInfo.AdminPassword, "123" };
            string token = "";

            for (int i = 0; i < passwords.Length; i++)
            {
                string body = "{\"username\":\"admin\",\"password\":\"" + passwords[i]
                    + "\",\"site_title\":\"OpenStarCloud\"}";
                string response = Http.PostJsonRaw(baseUrl + "/api/public/init/setup", body, 10000);
                if (response.Length > 0 && response.IndexOf("\"code\":200") >= 0)
                {
                    lock (_sync) _adminPassword = passwords[i];
                    Logger.Info("站点初始化完成（管理员密码长度 " + passwords[i].Length + "）。");
                    break;
                }
            }

            for (int i = 0; i < passwords.Length; i++)
            {
                Dictionary<string, object> body = new Dictionary<string, object>();
                body["username"] = "admin";
                body["password"] = passwords[i];
                Dictionary<string, object> result = Http.Post(baseUrl + "/api/auth/login", body, null);
                if (result != null && Json.GetInt(result, "code", 0) == 200)
                {
                    lock (_sync) _adminPassword = passwords[i];
                    token = Json.GetString(Json.GetDict(result, "data"), "token", "");
                    Logger.Info("管理员登录成功（密码长度 " + passwords[i].Length + "）。");
                    break;
                }
            }

            if (token.Length > 0)
            {
                ApplyGuestPolicy(baseUrl, token);
                ApplyAnnouncement(baseUrl, token);
            }
        }

        /// <summary>
        /// Replaces the stock OpenList announcement with the OpenStarCloud introduction.
        /// Only runs while the stored value is empty or still the OpenList default, so a
        /// user-customised announcement is never overwritten (including after restarts).
        /// </summary>
        private static void ApplyAnnouncement(string baseUrl, string token)
        {
            Dictionary<string, object> settings = Http.Get(baseUrl + "/api/public/settings", null);
            string current = "";
            if (settings != null) current = Json.GetString(Json.GetDict(settings, "data"), "announcement", "");
            if (current.Trim().Length > 0
                && current.IndexOf(AppInfo.OpenListDefaultAnnouncement, StringComparison.OrdinalIgnoreCase) < 0)
            {
                Logger.Info("站点公告已是自定义内容，保持不动。");
                return;
            }

            Dictionary<string, object> item = new Dictionary<string, object>();
            item["key"] = "announcement";
            item["value"] = AppInfo.SiteAnnouncement;
            item["type"] = "text";
            item["group"] = 1;  // model.SITE
            item["flag"] = 0;   // model.PUBLIC
            object[] items = new object[] { item };

            Dictionary<string, object> result = Http.Post(baseUrl + "/api/admin/setting/save", items, token);
            int code = result == null ? -1 : Json.GetInt(result, "code", -1);
            Logger.Info("站点公告初始化：" + (code == 200 ? "已写入 OpenStarCloud 公告" : "失败（code " + code + "）"));
        }

        /// <summary>Guest read-only so the browser UI can list files without logging in.</summary>
        private static void ApplyGuestPolicy(string baseUrl, string token)
        {
            Dictionary<string, object> users = Http.Get(baseUrl + "/api/admin/user/list?page=1&per_page=100", token);
            if (users == null || Json.GetInt(users, "code", 0) != 200) return;
            object[] content = Json.GetArray(Json.GetDict(users, "data"), "content");
            for (int i = 0; i < content.Length; i++)
            {
                Dictionary<string, object> user = content[i] as Dictionary<string, object>;
                if (user == null) continue;
                if (Json.GetString(user, "username", "") != "guest") continue;

                int permission = Json.GetInt(user, "permission", -1);
                bool disabled = Json.GetBool(user, "disabled", true);
                if (permission == 5376 && !disabled) return;

                user["permission"] = 5376;
                user["disabled"] = false;
                Dictionary<string, object> result = Http.Post(baseUrl + "/api/admin/user/update", user, token);
                Logger.Info("访客只读策略：" + (result == null ? "无响应" : Json.GetInt(result, "code", -1).ToString()));
                return;
            }
        }

        private static void WriteGoConfig(int port, string dataDir)
        {
            List<string> lines = new List<string>();
            lines.Add("  \"scheme\": { \"address\": \"0.0.0.0\", \"http_port\": " + port + ", \"https_port\": -1 }");
            lines.Add("  \"database\": { \"type\": \"sqlite3\", \"db_file\": " + Quote(Path.Combine(dataDir, "data.db")) + ", \"table_prefix\": \"x_\" }");
            lines.Add("  \"log\": { \"enable\": true, \"name\": " + Quote(Path.Combine(dataDir, "openlist.log")) + " }");
            lines.Add("  \"temp_dir\": " + Quote(Path.Combine(dataDir, "temp")));
            lines.Add("  \"guest_permission\": 5376");
            lines.Add("  \"guest_disabled\": false");
            if (Directory.Exists(AppInfo.WebDir))
                lines.Add("  \"dist_dir\": " + Quote(AppInfo.WebDir));

            string json = "{\r\n" + string.Join(",\r\n", lines.ToArray()) + "\r\n}\r\n";
            File.WriteAllText(Path.Combine(dataDir, "config.json"), json, new UTF8Encoding(false));
        }

        private static string Quote(string value)
        {
            StringBuilder sb = new StringBuilder();
            sb.Append('"');
            for (int i = 0; i < value.Length; i++)
            {
                char c = value[i];
                if (c == '\\') sb.Append("\\\\");
                else if (c == '"') sb.Append("\\\"");
                else if (c == '\r') sb.Append("\\r");
                else if (c == '\n') sb.Append("\\n");
                else if (c == '\t') sb.Append("\\t");
                else sb.Append(c);
            }
            sb.Append('"');
            return sb.ToString();
        }

        private void SetState(string state, string error)
        {
            lock (_sync)
            {
                _state = state;
                _error = error;
            }
            EventHandler handler = Changed;
            if (handler != null)
            {
                try { handler(this, EventArgs.Empty); }
                catch { }
            }
        }
    }
}
