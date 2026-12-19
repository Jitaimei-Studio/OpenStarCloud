using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net.Sockets;
using System.Text;
using System.Threading;

namespace OpenStarCloud
{
    internal enum BackendState
    {
        Stopped,
        Starting,
        Running,
        Error
    }

    /// <summary>Owns the OpenList child process: launch, health wait, watchdog, stop.</summary>
    internal sealed class BackendManager : IDisposable
    {
        private readonly object _sync = new object();
        private readonly Queue<string> _tail = new Queue<string>();
        private Process _proc;
        private int _port;
        private BackendState _state = BackendState.Stopped;
        private string _lastError = "";
        private string _version = "";
        private bool _stopping;
        private bool _disposing;
        private int _autoRestartCount;

        public event EventHandler StateChanged;
        public event EventHandler Ready;
        public event EventHandler VersionChanged;

        public BackendState State { get { return _state; } }
        public string LastError { get { return _lastError; } }
        public string Version { get { return _version; } }
        public int Port { get { return _port; } }

        public string Url
        {
            get
            {
                if (_port <= 0) return "";
                return "http://127.0.0.1:" + _port;
            }
        }

        public int MemoryMb
        {
            get
            {
                Process p;
                lock (_sync) { p = _proc; }
                if (p == null) return 0;
                try
                {
                    p.Refresh();
                    return (int)(p.WorkingSet64 / (1024 * 1024));
                }
                catch { return 0; }
            }
        }

        public void Start()
        {
            lock (_sync)
            {
                if (_state == BackendState.Starting || _state == BackendState.Running) return;
                _stopping = false;
                _autoRestartCount = 0;
                _lastError = "";
                SetStateLocked(BackendState.Starting, "");
            }
            Thread t = new Thread(BeginStart);
            t.IsBackground = true;
            t.Name = "osc-backend-start";
            t.Start();
        }

        public void Stop()
        {
            Process p;
            lock (_sync)
            {
                _stopping = true;
                p = _proc;
                _proc = null;
            }
            if (p != null)
            {
                try
                {
                    if (!p.HasExited)
                    {
                        Logger.Info("正在停止后端（PID " + p.Id + "）");
                        p.Kill();
                        if (!p.WaitForExit(4000))
                        {
                            TaskKill(p.Id);
                        }
                    }
                }
                catch (Exception ex)
                {
                    Logger.Warn("停止后端时出现异常：" + ex.Message);
                }
                try { p.Dispose(); } catch { }
            }
            DeletePidFile();
            lock (_sync)
            {
                _port = 0;
                SetStateLocked(BackendState.Stopped, "");
            }
        }

        public void Restart()
        {
            Stop();
            Thread.Sleep(350);
            Start();
        }

        private void BeginStart()
        {
            try
            {
                string exe = AppPaths.BackendExe;
                if (!File.Exists(exe))
                {
                    SetState(BackendState.Error, "找不到后端程序：" + exe);
                    return;
                }

                int preferred = ConfigBuilder.ReadConfiguredPort();
                int port = PortHelper.FindFree(preferred, 80);
                if (port < 0)
                {
                    SetState(BackendState.Error, "端口 " + preferred + " 附近没有可用端口");
                    return;
                }
                ConfigBuilder.Write(port);

                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = exe;
                psi.Arguments = "server --data \"" + AppPaths.DataDir + "\" --log-std";
                psi.WorkingDirectory = AppPaths.BaseDir;
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                psi.WindowStyle = ProcessWindowStyle.Hidden;
                psi.RedirectStandardOutput = true;
                psi.RedirectStandardError = true;
                try
                {
                    psi.StandardOutputEncoding = Encoding.UTF8;
                    psi.StandardErrorEncoding = Encoding.UTF8;
                }
                catch { }
                try
                {
                    // Only first-run: do not overwrite an existing admin password on upgrade.
                    if (!System.IO.File.Exists(AppPaths.InitMarker)
                        && !System.IO.File.Exists(AppPaths.AdminPasswordFile))
                    {
                        psi.EnvironmentVariables["OPENLIST_ADMIN_PASSWORD"] = AppInfo.AdminPassword;
                        psi.EnvironmentVariables["OPENLIST_ADMIN_PASSWORD_FILE"] = AppPaths.AdminPasswordFile;
                    }
                    psi.EnvironmentVariables["TZ"] = "Asia/Shanghai";
                }
                catch { }

                Process p = new Process();
                p.StartInfo = psi;
                p.EnableRaisingEvents = true;
                p.OutputDataReceived += OnOutput;
                p.ErrorDataReceived += OnOutput;
                p.Exited += OnExited;

                lock (_sync)
                {
                    if (_stopping) { p.Dispose(); return; }
                    _proc = p;
                    _port = port;
                }

                Logger.Info("启动后端：" + exe);
                Logger.Info("数据目录：" + AppPaths.DataDir + "，端口：" + port);
                p.Start();
                p.BeginOutputReadLine();
                p.BeginErrorReadLine();
                WritePidFile(p.Id);

                bool ready = WaitForPort(port, p, 120000);
                if (ready)
                {
                    lock (_sync)
                    {
                        if (_stopping) return;
                        SetStateLocked(BackendState.Running, "");
                    }
                    Logger.Info("后端已就绪：" + Url);
                    Raise(Ready);
                    ThreadPool.QueueUserWorkItem(delegate
                    {
                        Initializer.Run(Url, AppPaths.DataDir);
                    });
                    ThreadPool.QueueUserWorkItem(delegate
                    {
                        LoadVersion(exe);
                    });
                }
                else
                {
                    lock (_sync)
                    {
                        if (_stopping) return;
                        if (p.HasExited) return; // watchdog handles
                        SetStateLocked(BackendState.Error, "后端启动超时（120 秒）");
                    }
                }
            }
            catch (Exception ex)
            {
                Logger.Error("后端启动失败：" + ex);
                SetState(BackendState.Error, ex.Message);
            }
        }

        private bool WaitForPort(int port, Process p, int timeoutMs)
        {
            Stopwatch sw = Stopwatch.StartNew();
            while (sw.ElapsedMilliseconds < timeoutMs)
            {
                lock (_sync) { if (_stopping) return false; }
                try
                {
                    if (p.HasExited) return false;
                }
                catch { return false; }
                try
                {
                    using (TcpClient client = new TcpClient())
                    {
                        client.Connect("127.0.0.1", port);
                        return true;
                    }
                }
                catch { }
                Thread.Sleep(300);
            }
            return false;
        }

        private void OnOutput(object sender, DataReceivedEventArgs e)
        {
            if (e.Data == null) return;
            string line = e.Data;
            Logger.Backend(line);
            lock (_tail)
            {
                _tail.Enqueue(line);
                while (_tail.Count > 60) _tail.Dequeue();
            }
        }

        private void OnExited(object sender, EventArgs e)
        {
            Process p = sender as Process;
            int code = -1;
            try { if (p != null) code = p.ExitCode; }
            catch { }
            lock (_sync)
            {
                if (_proc == p) _proc = null;
            }
            try { if (p != null) p.Dispose(); } catch { }
            DeletePidFile();

            bool stopping;
            lock (_sync) { stopping = _stopping; }
            if (stopping || _disposing)
            {
                SetState(BackendState.Stopped, "");
                return;
            }

            if (_autoRestartCount < 1)
            {
                _autoRestartCount++;
                Logger.Warn("后端异常退出（code=" + code + "），1 秒后自动重启一次");
                SetState(BackendState.Starting, "后端异常退出，正在自动重启…");
                ThreadPool.QueueUserWorkItem(delegate
                {
                    Thread.Sleep(1000);
                    BeginStart();
                });
            }
            else
            {
                Logger.Error("后端再次异常退出（code=" + code + "），不再自动重启");
                SetState(BackendState.Error, "后端进程异常退出（code=" + code + "）");
            }
        }

        private void LoadVersion(string exe)
        {
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = exe;
                psi.Arguments = "version";
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                psi.RedirectStandardOutput = true;
                psi.RedirectStandardError = true;
                try { psi.StandardOutputEncoding = Encoding.UTF8; } catch { }
                using (Process p = Process.Start(psi))
                {
                    string output = p.StandardOutput.ReadToEnd();
                    string error = p.StandardError.ReadToEnd();
                    p.WaitForExit(8000);
                    string all = output + "\n" + error;
                    string version = FindLine(all, "Version:");
                    string web = FindLine(all, "WebVersion:");
                    if (version.Length > 0)
                    {
                        _version = version + (web.Length > 0 ? " / Web " + web : "");
                    }
                    else
                    {
                        _version = "未知";
                    }
                    Logger.Info("OpenList 版本：" + _version);
                    Raise(VersionChanged);
                }
            }
            catch (Exception ex)
            {
                Logger.Warn("读取 OpenList 版本失败：" + ex.Message);
                _version = "未知";
                Raise(VersionChanged);
            }
        }

        private static string FindLine(string text, string prefix)
        {
            string[] lines = text.Replace("\r", "").Split('\n');
            for (int i = 0; i < lines.Length; i++)
            {
                string line = lines[i].Trim();
                if (line.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
                {
                    return line.Substring(prefix.Length).Trim();
                }
            }
            return "";
        }

        private void SetState(BackendState state, string error)
        {
            lock (_sync) { SetStateLocked(state, error); }
        }

        private void SetStateLocked(BackendState state, string error)
        {
            _state = state;
            _lastError = error ?? "";
            EventHandler handler = StateChanged;
            if (handler != null)
            {
                try { handler(this, EventArgs.Empty); } catch { }
            }
        }

        private void Raise(EventHandler handler)
        {
            if (handler == null) return;
            try { handler(this, EventArgs.Empty); } catch { }
        }

        public string Tail(int lines)
        {
            lock (_tail)
            {
                string[] all = _tail.ToArray();
                int start = Math.Max(0, all.Length - lines);
                StringBuilder sb = new StringBuilder();
                for (int i = start; i < all.Length; i++) sb.AppendLine(all[i]);
                return sb.ToString();
            }
        }

        private void WritePidFile(int pid)
        {
            try { File.WriteAllText(AppPaths.PidFile, pid.ToString(), new UTF8Encoding(false)); }
            catch { }
        }

        private void DeletePidFile()
        {
            try { if (File.Exists(AppPaths.PidFile)) File.Delete(AppPaths.PidFile); }
            catch { }
        }

        private static void TaskKill(int pid)
        {
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo("taskkill", "/PID " + pid + " /T /F");
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                psi.WindowStyle = ProcessWindowStyle.Hidden;
                using (Process p = Process.Start(psi))
                {
                    p.WaitForExit(3000);
                }
            }
            catch { }
        }

        /// <summary>Kill a backend left behind by a crashed shell.</summary>
        public static void CleanupStale()
        {
            try
            {
                if (!File.Exists(AppPaths.PidFile)) return;
                string text = File.ReadAllText(AppPaths.PidFile).Trim();
                int pid;
                if (!int.TryParse(text, out pid)) { File.Delete(AppPaths.PidFile); return; }
                Process p = Process.GetProcessById(pid);
                if (p != null && !p.HasExited)
                {
                    string name = "";
                    try { name = p.ProcessName.ToLowerInvariant(); } catch { }
                    if (name.Contains("openlist"))
                    {
                        Logger.Warn("发现上次残留的后端进程（PID " + pid + "），已结束");
                        p.Kill();
                        p.WaitForExit(3000);
                    }
                }
                File.Delete(AppPaths.PidFile);
            }
            catch { }
        }

        /// <summary>Used by --stop / --uninstall-clean.</summary>
        public static void StopFromPidFile()
        {
            try
            {
                if (!File.Exists(AppPaths.PidFile)) return;
                int pid;
                if (int.TryParse(File.ReadAllText(AppPaths.PidFile).Trim(), out pid))
                {
                    try
                    {
                        Process p = Process.GetProcessById(pid);
                        if (p != null && !p.HasExited) p.Kill();
                    }
                    catch { }
                }
                File.Delete(AppPaths.PidFile);
            }
            catch { }
        }

        public void Dispose()
        {
            _disposing = true;
            Stop();
        }
    }
}
