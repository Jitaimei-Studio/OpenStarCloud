using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace OpenStarCloudSetup
{
    internal static class Program
    {
        [DllImport("kernel32.dll")]
        private static extern bool AttachConsole(int processId);

        [STAThread]
        private static int Main(string[] args)
        {
            string culture = GetArg(args, "--culture");
            string arch = GetArg(args, "--arch");
            string dir = GetArg(args, "--msi-dir");
            bool dryRun = HasArg(args, "--dry-run");

            bool zh = !string.IsNullOrEmpty(culture)
                ? culture.StartsWith("zh", StringComparison.OrdinalIgnoreCase)
                : CultureInfo.CurrentUICulture.Name.StartsWith("zh", StringComparison.OrdinalIgnoreCase);
            bool x64 = !string.IsNullOrEmpty(arch)
                ? string.Equals(arch, "x64", StringComparison.OrdinalIgnoreCase)
                : Environment.Is64BitOperatingSystem;
            if (string.IsNullOrEmpty(dir))
                dir = AppDomain.CurrentDomain.BaseDirectory;

            string file = "OpenStarCloud-0.1.12-" + (x64 ? "x64" : "x86") + (zh ? "" : "-en") + ".msi";
            string msi = Path.Combine(dir, file);

            if (dryRun)
            {
                AttachConsole(-1);
                Console.WriteLine("culture=" + (string.IsNullOrEmpty(culture) ? CultureInfo.CurrentUICulture.Name : culture));
                Console.WriteLine("arch=" + (x64 ? "x64" : "x86"));
                Console.WriteLine("selected=" + file);
                Console.WriteLine("path=" + msi);
                Console.WriteLine("exists=" + File.Exists(msi));
                return 0;
            }

            if (!File.Exists(msi))
            {
                MessageBox.Show(
                    (zh ? "找不到安装包：\r\n" : "Installer not found:\r\n") + msi,
                    "OpenStarCloud",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                return 2;
            }

            ProcessStartInfo psi = new ProcessStartInfo();
            psi.FileName = Path.Combine(Environment.SystemDirectory, "msiexec.exe");
            psi.Arguments = "/i \"" + msi + "\"";
            psi.UseShellExecute = false;
            psi.WorkingDirectory = dir;
            Process.Start(psi);
            return 0;
        }

        private static bool HasArg(string[] args, string value)
        {
            for (int i = 0; i < args.Length; i++)
                if (string.Equals(args[i], value, StringComparison.OrdinalIgnoreCase)) return true;
            return false;
        }

        private static string GetArg(string[] args, string key)
        {
            for (int i = 0; i < args.Length; i++)
            {
                if (string.Equals(args[i], key, StringComparison.OrdinalIgnoreCase))
                {
                    if (i + 1 < args.Length) return args[i + 1];
                }
                if (args[i].StartsWith(key + "=", StringComparison.OrdinalIgnoreCase))
                    return args[i].Substring(key.Length + 1);
            }
            return "";
        }
    }
}
