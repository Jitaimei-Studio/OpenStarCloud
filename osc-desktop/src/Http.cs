using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Security;
using System.Security.Cryptography.X509Certificates;
using System.Text;

namespace OpenStarCloud
{
    /// <summary>Small JSON-over-HTTP client tuned for the local OpenList API.</summary>
    internal static class Http
    {
        public static string LastError = "";

        static Http()
        {
            try
            {
                // TLS 1.2 for the update endpoint on Win7+ (XP simply throws and is ignored).
                ServicePointManager.SecurityProtocol = ServicePointManager.SecurityProtocol | (SecurityProtocolType)3072;
            }
            catch { }
            try
            {
                // 更新检查容忍证书错误（主机名不匹配、自签、过期、链不完整等），不能让证书校验失败或卡住检查。
                ServicePointManager.ServerCertificateValidationCallback =
                    delegate(object sender, X509Certificate certificate, X509Chain chain, SslPolicyErrors sslPolicyErrors)
                    {
                        return true;
                    };
            }
            catch { }
            try { ServicePointManager.Expect100Continue = false; } catch { }
        }

        public static Dictionary<string, object> Get(string url, string token)
        {
            return Request("GET", url, null, token, 15000);
        }

        public static Dictionary<string, object> Post(string url, object body, string token)
        {
            return Request("POST", url, body, token, 15000);
        }

        public static Dictionary<string, object> PostNoBody(string url, string token)
        {
            return Request("POST", url, null, token, 15000);
        }

        private static Dictionary<string, object> Request(string method, string url, object body, string token, int timeoutMs)
        {
            LastError = "";
            try
            {
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
                req.Method = method;
                req.Proxy = null;
                req.Timeout = timeoutMs;
                req.ReadWriteTimeout = timeoutMs;
                req.KeepAlive = false;
                req.UserAgent = "OpenStarCloud-Desktop/" + AppInfo.Version;
                req.Accept = "application/json";
                if (!string.IsNullOrEmpty(token))
                {
                    req.Headers["Authorization"] = token;
                }

                if (body != null)
                {
                    byte[] data = Encoding.UTF8.GetBytes(Json.Stringify(body));
                    req.ContentType = "application/json; charset=utf-8";
                    req.ContentLength = data.Length;
                    using (Stream s = req.GetRequestStream())
                    {
                        s.Write(data, 0, data.Length);
                    }
                }
                else if (method == "POST")
                {
                    req.ContentLength = 0;
                }

                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                {
                    string text = ReadAll(resp);
                    object parsed = Json.Parse(text);
                    Dictionary<string, object> d = parsed as Dictionary<string, object>;
                    if (d != null) return d;
                    d = new Dictionary<string, object>();
                    d["code"] = (int)resp.StatusCode;
                    d["message"] = text;
                    return d;
                }
            }
            catch (WebException ex)
            {
                try
                {
                    if (ex.Response != null)
                    {
                        string text = ReadAll((HttpWebResponse)ex.Response);
                        object parsed = Json.Parse(text);
                        Dictionary<string, object> d = parsed as Dictionary<string, object>;
                        if (d != null)
                        {
                            if (!d.ContainsKey("code"))
                            {
                                d["code"] = (int)((HttpWebResponse)ex.Response).StatusCode;
                            }
                            return d;
                        }
                        d = new Dictionary<string, object>();
                        d["code"] = (int)((HttpWebResponse)ex.Response).StatusCode;
                        d["message"] = text;
                        return d;
                    }
                }
                catch { }
                LastError = ex.Message;
                return null;
            }
            catch (Exception ex)
            {
                LastError = ex.Message;
                return null;
            }
        }

        private static string ReadAll(HttpWebResponse resp)
        {
            using (Stream s = resp.GetResponseStream())
            using (StreamReader reader = new StreamReader(s, Encoding.UTF8))
            {
                return reader.ReadToEnd();
            }
        }

        /// <summary>Raw GET used by the update checker (HTTPS with an HTTP fallback).</summary>
        public static string GetRaw(string url, int timeoutMs, out string error)
        {
            error = "";
            try
            {
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
                req.Method = "GET";
                req.Proxy = null;
                req.Timeout = timeoutMs;
                req.ReadWriteTimeout = timeoutMs;
                req.KeepAlive = false;
                req.UserAgent = "OpenStarCloud-Desktop/" + AppInfo.Version;
                req.Accept = "application/json";
                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                {
                    return ReadAll(resp);
                }
            }
            catch (Exception ex)
            {
                error = ex.Message;
                return null;
            }
        }
    }
}
