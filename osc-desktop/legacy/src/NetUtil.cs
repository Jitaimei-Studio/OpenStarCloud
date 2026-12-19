using System;
using System.Net.Sockets;

namespace OpenStarCloud.Legacy
{
    internal static class NetUtil
    {
        /// <summary>TCP connect probe; true when something is listening.</summary>
        public static bool PortOpen(string host, int port, int timeoutMs)
        {
            TcpClient client = null;
            try
            {
                client = new TcpClient();
                IAsyncResult ar = client.BeginConnect(host, port, null, null);
                if (!ar.AsyncWaitHandle.WaitOne(timeoutMs, false)) return false;
                client.EndConnect(ar);
                return client.Connected;
            }
            catch
            {
                return false;
            }
            finally
            {
                if (client != null)
                {
                    try { client.Close(); }
                    catch { }
                }
            }
        }
    }
}
