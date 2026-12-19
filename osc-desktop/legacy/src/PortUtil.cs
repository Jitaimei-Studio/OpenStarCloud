using System;
using System.Net;
using System.Net.Sockets;
using System.Text;

namespace OpenStarCloud.Legacy
{
    internal static class PortUtil
    {
        public const int StartPort = 9178;
        public const int EndPort = 9198;

        public static bool IsFree(int port)
        {
            if (NetUtil.PortOpen("127.0.0.1", port, 200)) return false;

            TcpListener listener = null;
            try
            {
                listener = new TcpListener(IPAddress.Any, port);
                listener.Start();
                return true;
            }
            catch
            {
                return false;
            }
            finally
            {
                if (listener != null)
                {
                    try { listener.Stop(); }
                    catch { }
                }
            }
        }

        public static bool IsOpen(int port)
        {
            return NetUtil.PortOpen("127.0.0.1", port, 500);
        }

        /// <summary>9178..9198 in order; 0 when everything is taken (the caller logs the range).</summary>
        public static int FindFree(out string tried)
        {
            StringBuilder sb = new StringBuilder();
            for (int port = StartPort; port <= EndPort; port++)
            {
                if (IsFree(port))
                {
                    tried = sb.ToString();
                    return port;
                }
                if (sb.Length > 0) sb.Append(", ");
                sb.Append(port);
            }
            tried = sb.ToString();
            return 0;
        }
    }
}
