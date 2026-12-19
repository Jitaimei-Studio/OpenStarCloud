using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace OpenStarCloud.Legacy
{
    internal static class Program
    {
        private const string MutexName = "OpenStarCloudLegacy";
        private static Mutex _mutex;

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern IntPtr FindWindow(string className, string windowName);

        [DllImport("user32.dll")]
        private static extern bool ShowWindow(IntPtr hwnd, int command);

        [DllImport("user32.dll")]
        private static extern bool SetForegroundWindow(IntPtr hwnd);

        [STAThread]
        private static void Main(string[] args)
        {
            if (HasArg(args, "--selftest"))
            {
                RunSelfTest(args);
                return;
            }

            bool restart = HasArg(args, "--restart");
            if (!AcquireInstance(restart))
            {
                if (!restart) FocusExisting();
                return;
            }

            try
            {
                if (OsInfo.AtLeastXp) Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);

                Settings settings = Settings.Load();
                settings.AutoStart = AutoStart.IsEnabled();
                Strings.Configure(settings.Language);

                Logger.Info("启动 " + AppInfo.ClientVersion
                    + "，OS=" + OsInfo.DisplayName + " " + OsInfo.VersionText
                    + "，模式=" + (OsInfo.IsLegacyBackend ? "legacy" : "go"));

                Application.ThreadException += OnThreadException;
                AppDomain.CurrentDomain.UnhandledException += OnUnhandledException;

                bool hidden = HasArg(args, "--minimized");
                Application.Run(new MainForm(settings, hidden, false));
            }
            catch (Exception ex)
            {
                Logger.Error("启动失败：" + ex.ToString());
                MessageBox.Show(ex.Message, AppInfo.WindowTitle, MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
            finally
            {
                if (_mutex != null)
                {
                    try { _mutex.ReleaseMutex(); }
                    catch { }
                    try { _mutex.Close(); }
                    catch { }
                }
            }
        }

        private static bool AcquireInstance(bool wait)
        {
            int attempts = wait ? 40 : 1;
            for (int i = 0; i < attempts; i++)
            {
                bool created;
                Mutex mutex = new Mutex(true, MutexName, out created);
                if (created)
                {
                    _mutex = mutex;
                    return true;
                }
                try { mutex.Close(); }
                catch { }
                if (i + 1 < attempts) Thread.Sleep(250);
            }
            return false;
        }

        private static void FocusExisting()
        {
            try
            {
                IntPtr hwnd = FindWindow(null, AppInfo.WindowTitle);
                if (hwnd == IntPtr.Zero) return;
                ShowWindow(hwnd, 9);
                SetForegroundWindow(hwnd);
            }
            catch
            {
            }
        }

        private static void RunSelfTest(string[] args)
        {
            string path = ArgValue(args, "--selftest");
            if (string.IsNullOrEmpty(path)) path = Path.Combine(AppInfo.ExeDir, "selftest.txt");
            try
            {
                Settings settings = Settings.Load();
                Strings.Configure(settings.Language);
                SelfTest.Run(path, settings);
            }
            catch (Exception ex)
            {
                try { File.WriteAllText(path + ".error.txt", ex.ToString(), new UTF8Encoding(false)); }
                catch { }
            }
        }

        private static bool HasArg(string[] args, string name)
        {
            if (args == null) return false;
            for (int i = 0; i < args.Length; i++)
            {
                if (string.Equals(args[i], name, StringComparison.OrdinalIgnoreCase)) return true;
            }
            return false;
        }

        private static string ArgValue(string[] args, string name)
        {
            if (args == null) return "";
            for (int i = 0; i < args.Length - 1; i++)
            {
                if (string.Equals(args[i], name, StringComparison.OrdinalIgnoreCase)) return args[i + 1];
            }
            return "";
        }

        private static void OnThreadException(object sender, ThreadExceptionEventArgs e)
        {
            Logger.Error("UI 线程异常：" + e.Exception);
            try
            {
                MessageBox.Show(e.Exception.Message, AppInfo.WindowTitle, MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
            catch
            {
            }
        }

        private static void OnUnhandledException(object sender, UnhandledExceptionEventArgs e)
        {
            Logger.Error("未处理异常：" + e.ExceptionObject);
        }
    }
}
