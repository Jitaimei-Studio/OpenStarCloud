using System;
using System.IO;
using System.Net;
using System.Text;

namespace OpenStarCloud.Legacy
{
    internal static class HttpUtil
    {
        /// <summary>POST a JSON body; returns the response text ("" on transport failure).</summary>
        public static string PostJson(string url, string json, int timeoutMs)
        {
            try
            {
                HttpWebRequest request = (HttpWebRequest)WebRequest.Create(url);
                request.Method = "POST";
                request.ContentType = "application/json; charset=utf-8";
                request.Timeout = timeoutMs;
                request.ReadWriteTimeout = timeoutMs;
                request.Proxy = null;
                request.KeepAlive = false;
                try { request.ServicePoint.Expect100Continue = false; }
                catch { }

                byte[] body = Encoding.UTF8.GetBytes(json);
                request.ContentLength = body.Length;
                using (Stream stream = request.GetRequestStream())
                {
                    stream.Write(body, 0, body.Length);
                }

                using (HttpWebResponse response = (HttpWebResponse)request.GetResponse())
                using (StreamReader reader = new StreamReader(response.GetResponseStream(), Encoding.UTF8))
                {
                    return reader.ReadToEnd();
                }
            }
            catch (WebException ex)
            {
                try
                {
                    if (ex.Response != null)
                    {
                        using (Stream stream = ex.Response.GetResponseStream())
                        using (StreamReader reader = new StreamReader(stream, Encoding.UTF8))
                        {
                            return reader.ReadToEnd();
                        }
                    }
                }
                catch
                {
                }
                return "";
            }
            catch (Exception ex)
            {
                Logger.Warn("HTTP 请求失败：" + url + " - " + ex.Message);
                return "";
            }
        }
    }
}
