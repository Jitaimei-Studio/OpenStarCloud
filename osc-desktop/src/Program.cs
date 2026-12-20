using System;
using System.Threading;
using System.Windows;
using System.Windows.Media;
using System.Windows.Threading;

namespace OpenStarCloud
{
    internal static class Program
    {
        private static Mutex _mutex;
        private static EventWaitHandle _showEvent;

        [STAThread]
        public static void Main(string[] args)
        {
            try
            {
                AppPaths.Ensure();
                Theme.Ensure();
                Logger.Init();
                Logger.Info("命令行参数：" + string.Join(" ", args));
            }
            catch { }

            bool minimized = HasArg(args, "--minimized");
            bool settings = HasArg(args, "--settings");
            bool demoTray = HasArg(args, "--demo-tray-menu");
            string screenshotPath = GetArgValue(args, "--shot");
            string trayShotPath = GetArgValue(args, "--tray-shot");
            bool shotExit = HasArg(args, "--shot-exit");
            TestMode.AutoAddLocal = GetArgValue(args, "--auto-add-local");
            TestMode.DialogShot = GetArgValue(args, "--dialog-shot");
            TestMode.Mounts = HasArg(args, "--mounts");
            TestMode.LogShot = HasArg(args, "--log-shot");
            TestMode.ThemeCycle = HasArg(args, "--theme-cycle");
            string shotDelay = GetArgValue(args, "--shot-delay");
            int delaySeconds;
            if (int.TryParse(shotDelay, out delaySeconds) && delaySeconds > 0) TestMode.ShotDelaySeconds = delaySeconds;
            TestMode.UpdateManifest = GetArgValue(args, "--update-manifest");
            TestMode.UpdateCurrentVersion = GetArgValue(args, "--update-current-version");
            TestMode.UpdateShot = GetArgValue(args, "--update-shot");
            TestMode.UpdateDownloadShot = GetArgValue(args, "--update-download-shot");
            TestMode.UpdateProgressShot = GetArgValue(args, "--update-progress-shot");
            TestMode.UpdateCheckOnly = HasArg(args, "--update-check");
            int updateCode;
            if (int.TryParse(GetArgValue(args, "--update-current-code"), out updateCode))
                TestMode.UpdateCurrentCode = updateCode;

            if (HasArg(args, "--stop"))
            {
                BackendManager.StopFromPidFile();
                return;
            }
            if (HasArg(args, "--shutdown"))
            {
                try
                {
                    Logger.Info("发送 --shutdown 控制信号");
                    using (EventWaitHandle ev = EventWaitHandle.OpenExisting(@"Local\OpenStarCloud.Shutdown"))
                    {
                        ev.Set();
                    }
                }
                catch (Exception ex)
                {
                    Logger.Warn("发送 --shutdown 失败：" + ex.Message);
                }
                return;
            }
            if (HasArg(args, "--autostart-on"))
            {
                Logger.Info("CLI：开启开机自启");
                AutoStart.Set(true);
                return;
            }
            if (HasArg(args, "--autostart-off"))
            {
                Logger.Info("CLI：关闭开机自启");
                AutoStart.Set(false);
                return;
            }
            if (HasArg(args, "--uninstall-clean"))
            {
                BackendManager.StopFromPidFile();
                AutoStart.Set(false);
                return;
            }

            bool created;
            _mutex = new Mutex(true, @"Local\OpenStarCloud.Desktop", out created);
            if (!created)
            {
                try
                {
                    _showEvent = EventWaitHandle.OpenExisting(@"Local\OpenStarCloud.Show");
                    _showEvent.Set();
                }
                catch { }
                return;
            }

            try
            {
                AppPaths.Ensure();
                Theme.Ensure();
                Logger.Init();
                Logger.Info("OpenStarCloud 桌面版启动，版本 " + AppInfo.VersionText + "，系统 " +
                    Environment.OSVersion.VersionString + "，IE " + IeHelper.Major);
                if (AppPaths.IsXp)
                {
                    try { RenderOptions.ProcessRenderMode = System.Windows.Interop.RenderMode.SoftwareOnly; }
                    catch { }
                }
                IeHelper.ConfigureEmulation();
                WebPackage.EnsureExtracted();
            }
            catch (Exception ex)
            {
                MessageBox.Show("OpenStarCloud 初始化失败：\n" + ex.Message + "\n\n请查看日志：" + AppPaths.AppLog,
                    "OpenStarCloud", MessageBoxButton.OK, MessageBoxImage.Error);
                return;
            }

            Application app = new Application();
            app.ShutdownMode = ShutdownMode.OnExplicitShutdown;
            app.DispatcherUnhandledException += delegate(object sender, DispatcherUnhandledExceptionEventArgs e)
            {
                Logger.Error("未处理的 UI 异常：" + e.Exception);
                e.Handled = true;
            };
            AppDomain.CurrentDomain.UnhandledException += delegate(object sender, UnhandledExceptionEventArgs e)
            {
                Logger.Error("未处理的异常：" + e.ExceptionObject);
            };

            MainWindow window = new MainWindow(minimized, settings, demoTray, screenshotPath, trayShotPath, shotExit);
            _showEvent = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\OpenStarCloud.Show");
            StartShowListener(window);

            app.Run(window);
            GC.KeepAlive(_mutex);
        }

        private static void StartShowListener(MainWindow window)
        {
            Thread t = new Thread(delegate()
            {
                try
                {
                    while (true)
                    {
                        _showEvent.WaitOne();
                        window.Dispatcher.BeginInvoke(new Action(window.ActivateFromSecondInstance));
                    }
                }
                catch { }
            });
            t.IsBackground = true;
            t.Name = "osc-single-instance";
            t.Start();

            Thread shutdown = new Thread(delegate()
            {
                try
                {
                    using (EventWaitHandle ev = new EventWaitHandle(false, EventResetMode.AutoReset,
                        @"Local\OpenStarCloud.Shutdown"))
                    {
                        while (true)
                        {
                            ev.WaitOne();
                            window.Dispatcher.BeginInvoke(new Action(window.ExitFromControl));
                        }
                    }
                }
                catch { }
            });
            shutdown.IsBackground = true;
            shutdown.Name = "osc-shutdown";
            shutdown.Start();
        }

        private static bool HasArg(string[] args, string value)
        {
            for (int i = 0; i < args.Length; i++)
            {
                if (string.Equals(args[i], value, StringComparison.OrdinalIgnoreCase)) return true;
            }
            return false;
        }

        private static string GetArgValue(string[] args, string key)
        {
            for (int i = 0; i + 1 < args.Length; i++)
            {
                if (string.Equals(args[i], key, StringComparison.OrdinalIgnoreCase)) return args[i + 1];
                if (args[i].StartsWith(key + "=", StringComparison.OrdinalIgnoreCase)) return args[i].Substring(key.Length + 1);
            }
            return "";
        }
    }
}
