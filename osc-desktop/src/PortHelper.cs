using System;
using System.Net;
using System.Net.Sockets;

namespace OpenStarCloud
{
    internal static class PortHelper
    {
        public static bool IsFree(int port)
        {
            if (port < 1 || port > 65535) return false;
            TcpListener listener = null;
            try
            {
                listener = new TcpListener(IPAddress.Loopback, port);
                listener.Start();
                return true;
            }
            catch (SocketException)
            {
                return false;
            }
            catch (Exception)
            {
                return false;
            }
            finally
            {
                if (listener != null)
                {
                    try { listener.Stop(); } catch { }
                }
            }
        }

        /// <summary>Return the first free port at or after start, or -1.</summary>
        public static int FindFree(int start, int attempts)
        {
            for (int i = 0; i < attempts; i++)
            {
                int p = start + i;
                if (p > 65535) break;
                if (IsFree(p)) return p;
            }
            return -1;
        }
    }
}
