using System;
using System.Diagnostics;

namespace OpenStarCloud.Legacy
{
    internal static class Browser
    {
        public static bool Open(string url)
        {
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo(url);
                psi.UseShellExecute = true;
                Process.Start(psi);
                return true;
            }
            catch (Exception ex)
            {
                Logger.Error("打开浏览器失败：" + url + " - " + ex.Message);
                return false;
            }
        }
    }
}
