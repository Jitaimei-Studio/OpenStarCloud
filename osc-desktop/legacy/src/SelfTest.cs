using System;
using System.IO;
using System.Text;

namespace OpenStarCloud.Legacy
{
    /// <summary>
    /// Headless diagnostics used by build.cmd: dumps the OS branch and which
    /// controls each window created. Invoked as: --selftest &lt;report path&gt;
    /// with OSC_LEGACY_FAKE_OS optionally set.
    /// </summary>
    internal static class SelfTest
    {
        public static void Run(string path, Settings settings)
        {
            StringBuilder sb = new StringBuilder();
            sb.AppendLine("client.version=" + AppInfo.ClientVersion);
            sb.AppendLine("client.code=" + AppInfo.VersionCode);
            sb.AppendLine("backend.version=" + BuildInfo.Backend);
            sb.AppendLine("backend.web=" + BuildInfo.Web);
            sb.AppendLine("backend.legacy=" + BuildInfo.Legacy);
            sb.AppendLine("es5.version=" + BuildInfo.Es5);
            sb.AppendLine("es3.version=" + BuildInfo.Es3);
            sb.AppendLine("os.version=" + OsInfo.VersionText);
            sb.AppendLine("os.name=" + OsInfo.DisplayName);
            sb.AppendLine("os.fake=" + Bool(OsInfo.IsFake));
            sb.AppendLine("os.legacyShell=" + Bool(OsInfo.IsLegacyShell));
            sb.AppendLine("lang=" + (Strings.IsChinese ? "zh" : "en"));

            using (MainForm main = new MainForm(settings, false, true))
            {
                sb.Append(main.DumpDiagnostics());
            }

            using (SettingsForm form = new SettingsForm(settings, OsInfo.IsLegacyBackend))
            {
                sb.Append(form.DumpDiagnostics());
            }

            File.WriteAllText(path, sb.ToString(), new UTF8Encoding(true));
            Logger.Info("自检完成：" + path);
        }

        private static string Bool(bool value)
        {
            return value ? "true" : "false";
        }
    }
}
