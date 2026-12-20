using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Security;
using System.Security.Cryptography.X509Certificates;
using System.Text;

namespace OpenStarCloud.Legacy
{
    /// <summary>Small JSON-over-HTTP client (works on .NET 2.0 / Windows 2000).</summary>
    internal static class Http
    {
        public static string LastError = "";

        static Http()
        {
            try
            {
                ServicePointManager.SecurityProtocol =
                    ServicePointManager.SecurityProtocol | (SecurityProtocolType)3072;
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
            try { ServicePointManager.Expect100Continue = false; }
            catch { }
        }

        public static Dictionary<string, object> Get(string url, string token)
        {
            return Request("GET", url, null, token, 15000);
        }

        public static Dictionary<string, object> Post(string url, object body, string token)
        {
            return Request("POST", url, body, token, 20000);
        }

        public static Dictionary<string, object> PostNoBody(string url, string token)
        {
            return Request("POST", url, null, token, 20000);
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
                req.UserAgent = "OpenStarCloud-Legacy/" + AppInfo.ClientVersion;
                req.Accept = "application/json";
                if (!string.IsNullOrEmpty(token)) req.Headers["Authorization"] = token;

                if (body != null)
                {
                    byte[] data = Encoding.UTF8.GetBytes(Json.Stringify(body));
                    req.ContentType = "application/json; charset=utf-8";
                    req.ContentLength = data.Length;
                    using (Stream s = req.GetRequestStream()) s.Write(data, 0, data.Length);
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
                // Keep the HTTP status for callers that must tell 404/501 (route missing)
                // apart from a real protocol error, even when the body is HTML.
                HttpWebResponse errorResponse = ex.Response as HttpWebResponse;
                if (errorResponse != null)
                {
                    int status = (int)errorResponse.StatusCode;
                    string text = "";
                    try { text = ReadAll(errorResponse); }
                    catch { }
                    object parsed = null;
                    try { parsed = Json.Parse(text); }
                    catch { }
                    Dictionary<string, object> d = parsed as Dictionary<string, object>;
                    if (d == null) d = new Dictionary<string, object>();
                    if (!d.ContainsKey("code")) d["code"] = status;
                    if (!d.ContainsKey("message")) d["message"] = text;
                    LastError = ex.Message;
                    return d;
                }
                LastError = ex.Message;
                return null;
            }
            catch (Exception ex)
            {
                LastError = ex.Message;
                return null;
            }
        }

        public static string PostJsonRaw(string url, string json, int timeoutMs)
        {
            LastError = "";
            try
            {
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
                req.Method = "POST";
                req.ContentType = "application/json; charset=utf-8";
                req.Proxy = null;
                req.Timeout = timeoutMs;
                req.ReadWriteTimeout = timeoutMs;
                req.KeepAlive = false;
                req.UserAgent = "OpenStarCloud-Legacy/" + AppInfo.ClientVersion;
                byte[] data = Encoding.UTF8.GetBytes(json);
                req.ContentLength = data.Length;
                using (Stream s = req.GetRequestStream()) s.Write(data, 0, data.Length);
                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                {
                    return ReadAll(resp);
                }
            }
            catch (WebException ex)
            {
                try
                {
                    if (ex.Response != null) return ReadAll((HttpWebResponse)ex.Response);
                }
                catch { }
                LastError = ex.Message;
                return "";
            }
            catch (Exception ex)
            {
                LastError = ex.Message;
                return "";
            }
        }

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
                req.UserAgent = "OpenStarCloud-Legacy/" + AppInfo.ClientVersion;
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

        public static bool Download(string url, string path, DownloadProgress progress)
        {
            LastError = "";
            try
            {
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
                req.Method = "GET";
                req.Proxy = null;
                req.Timeout = 30000;
                req.ReadWriteTimeout = 60000;
                req.KeepAlive = false;
                req.UserAgent = "OpenStarCloud-Legacy/" + AppInfo.ClientVersion;

                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                using (Stream input = resp.GetResponseStream())
                using (FileStream output = new FileStream(path, FileMode.Create, FileAccess.Write, FileShare.None))
                {
                    long total = resp.ContentLength;
                    byte[] buffer = new byte[65536];
                    long done = 0;
                    int read;
                    while ((read = input.Read(buffer, 0, buffer.Length)) > 0)
                    {
                        output.Write(buffer, 0, read);
                        done += read;
                        if (progress != null) progress(done, total);
                    }
                }
                return true;
            }
            catch (Exception ex)
            {
                LastError = ex.Message;
                try { if (File.Exists(path)) File.Delete(path); }
                catch { }
                return false;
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
    }

    internal delegate void DownloadProgress(long done, long total);
}
