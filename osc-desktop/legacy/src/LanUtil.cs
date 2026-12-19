using System;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;

namespace OpenStarCloud.Legacy
{
    internal static class LanUtil
    {
        /// <summary>First usable IPv4 LAN address, "" when offline.</summary>
        public static string GetLanIp()
        {
            try
            {
                NetworkInterface[] nics = NetworkInterface.GetAllNetworkInterfaces();
                for (int i = 0; i < nics.Length; i++)
                {
                    NetworkInterface nic = nics[i];
                    if (nic.OperationalStatus != OperationalStatus.Up) continue;
                    if (nic.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
                    if (nic.NetworkInterfaceType == NetworkInterfaceType.Tunnel) continue;
                    if (IsVirtual(nic)) continue;
                    IPInterfaceProperties props = nic.GetIPProperties();
                    foreach (UnicastIPAddressInformation addr in props.UnicastAddresses)
                    {
                        if (addr.Address.AddressFamily != AddressFamily.InterNetwork) continue;
                        string ip = addr.Address.ToString();
                        if (ip.StartsWith("127.") || ip.StartsWith("169.254.")) continue;
                        return ip;
                    }
                }
            }
            catch
            {
            }

            try
            {
                IPAddress[] addresses = Dns.GetHostAddresses(Dns.GetHostName());
                for (int i = 0; i < addresses.Length; i++)
                {
                    if (addresses[i].AddressFamily != AddressFamily.InterNetwork) continue;
                    string ip = addresses[i].ToString();
                    if (ip.StartsWith("127.") || ip.StartsWith("169.254.")) continue;
                    return ip;
                }
            }
            catch
            {
            }

            return "";
        }

        private static bool IsVirtual(NetworkInterface nic)
        {
            string text = (nic.Name + " " + nic.Description).ToLowerInvariant();
            string[] keywords = new string[]
            {
                "virtual", "hyper-v", "vethernet", "vmware", "virtualbox", "vbox",
                "tap-", "tun", "loopback", "bluetooth", "npcap", "wintun", "wireguard"
            };
            for (int i = 0; i < keywords.Length; i++)
            {
                if (text.IndexOf(keywords[i]) >= 0) return true;
            }
            return false;
        }
    }
}
