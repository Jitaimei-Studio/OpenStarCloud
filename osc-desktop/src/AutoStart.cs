using System;
using Microsoft.Win32;

namespace OpenStarCloud
{
    /// <summary>HKCU Run entry for "start with Windows".</summary>
    internal static class AutoStart
    {
        private const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string ValueName = "OpenStarCloud";

        public static bool IsEnabled
        {
            get
            {
                try
                {
                    using (RegistryKey key = Registry.CurrentUser.OpenSubKey(RunKey, false))
                    {
                        if (key == null) return false;
                        return key.GetValue(ValueName) != null;
                    }
                }
                catch { return false; }
            }
        }

        public static void Set(bool enabled)
        {
            try
            {
                Logger.Info("写入开机自启：" + (enabled ? "开启" : "关闭"));
                using (RegistryKey key = Registry.CurrentUser.CreateSubKey(RunKey))
                {
                    if (key == null) return;
                    if (enabled)
                    {
                        key.SetValue(ValueName, "\"" + AppPaths.ExePath + "\" --minimized", RegistryValueKind.String);
                    }
                    else
                    {
                        key.DeleteValue(ValueName, false);
                    }
                }
                Logger.Info("开机自启：" + (enabled ? "已开启" : "已关闭"));
            }
            catch (Exception ex)
            {
                Logger.Warn("写入开机自启失败：" + ex.Message);
            }
        }
    }
}
