using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Net;
using System.Net.NetworkInformation;
using System.Text;

namespace OpenStarCloud
{
    internal sealed class LanAddress
    {
        public string Ip = "";
        public string InterfaceName = "";
        public string InterfaceType = "";
        public bool HasGateway;
        public bool Virtual;
    }

    internal static class LanHelper
    {
        public static List<LanAddress> List()
        {
            List<LanAddress> list = new List<LanAddress>();
            try
            {
                NetworkInterface[] nics = NetworkInterface.GetAllNetworkInterfaces();
                for (int i = 0; i < nics.Length; i++)
                {
                    NetworkInterface ni = nics[i];
                    if (ni.OperationalStatus != OperationalStatus.Up) continue;
                    if (ni.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
                    IPInterfaceProperties props = ni.GetIPProperties();
                    bool gateway = false;
                    for (int g = 0; g < props.GatewayAddresses.Count; g++)
                    {
                        if (props.GatewayAddresses[g].Address != null
                            && props.GatewayAddresses[g].Address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork)
                        {
                            gateway = true;
                            break;
                        }
                    }
                    foreach (UnicastIPAddressInformation ua in props.UnicastAddresses)
                    {
                        if (ua.Address.AddressFamily != System.Net.Sockets.AddressFamily.InterNetwork) continue;
                        if (IPAddress.IsLoopback(ua.Address)) continue;
                        string ip = ua.Address.ToString();
                        if (ip.StartsWith("169.254.", StringComparison.Ordinal)) continue;
                        LanAddress a = new LanAddress();
                        a.Ip = ip;
                        a.InterfaceName = ni.Name;
                        a.InterfaceType = ni.NetworkInterfaceType.ToString();
                        a.HasGateway = gateway;
                        a.Virtual = IsVirtual(ni);
                        list.Add(a);
                    }
                }
            }
            catch (Exception ex)
            {
                Logger.Warn("枚举局域网地址失败：" + ex.Message);
            }
            list.Sort(delegate(LanAddress a, LanAddress b) { return Score(a).CompareTo(Score(b)); });
            return list;
        }

        public static string Primary()
        {
            List<LanAddress> list = List();
            return list.Count > 0 ? list[0].Ip : "";
        }

        public static int CountPhysical()
        {
            int n = 0;
            List<LanAddress> list = List();
            for (int i = 0; i < list.Count; i++) if (!list[i].Virtual) n++;
            return n;
        }

        private static int Score(LanAddress a)
        {
            int score = 0;
            if (a.Virtual) score += 100;
            if (!a.HasGateway) score += 20;
            if (a.InterfaceType == "Ethernet") score += 0;
            else if (a.InterfaceType == "Wireless80211") score += 2;
            else score += 10;
            return score;
        }

        private static bool IsVirtual(NetworkInterface ni)
        {
            string text = (ni.Name + " " + ni.Description).ToLowerInvariant();
            string[] keys = new string[]
            {
                "vmware", "virtualbox", "hyper-v", "vethernet", "tap-", "tap adapter",
                "zerotier", "nodebabylink", "wsl", "docker", "loopback", "bluetooth",
                "wi-fi direct", "本地连接*", "vpn", "tunnel", "teredo", "isatap"
            };
            for (int i = 0; i < keys.Length; i++)
                if (text.IndexOf(keys[i], StringComparison.OrdinalIgnoreCase) >= 0) return true;
            return false;
        }

        public static bool HasFirewallRule()
        {
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = Environment.GetFolderPath(Environment.SpecialFolder.System) + "\\netsh.exe";
                psi.Arguments = "advfirewall firewall show rule name=\"OpenStarCloud\"";
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                psi.RedirectStandardOutput = true;
                psi.RedirectStandardError = true;
                using (Process p = Process.Start(psi))
                {
                    string output = p.StandardOutput.ReadToEnd() + p.StandardError.ReadToEnd();
                    p.WaitForExit(5000);
                    if (output.IndexOf("No rules match", StringComparison.OrdinalIgnoreCase) >= 0) return false;
                    if (output.IndexOf("没有与指定条件匹配的规则", StringComparison.Ordinal) >= 0) return false;
                    return output.IndexOf("OpenStarCloud", StringComparison.OrdinalIgnoreCase) >= 0;
                }
            }
            catch (Exception ex)
            {
                Logger.Warn("检查防火墙规则失败：" + ex.Message);
                return false;
            }
        }

        public static string Describe()
        {
            List<LanAddress> list = List();
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < list.Count; i++)
            {
                if (sb.Length > 0) sb.Append("; ");
                sb.Append(list[i].Ip).Append(" (").Append(list[i].InterfaceName).Append(")");
            }
            return sb.ToString();
        }
    }
}
