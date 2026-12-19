using System;
using System.IO;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Threading;

namespace OpenStarCloud
{
    /// <summary>Streams the setup to %LOCALAPPDATA%\OpenStarCloud\updates and verifies SHA256.</summary>
    internal sealed class UpdateDownloader
    {
        private volatile bool _cancel;
        private HttpWebRequest _request;

        public Action<long, long> Progress;
        public Action<bool, string, string> Completed;

        public void Start(string url, string destDir, string version, long expectedSize, string expectedSha)
        {
            Thread t = new Thread(new ThreadStart(delegate
            {
                Download(url, destDir, version, expectedSize, expectedSha);
            }));
            t.IsBackground = true;
            t.Name = "osc-update-download";
            t.Start();
        }

        public void Cancel()
        {
            _cancel = true;
            try { if (_request != null) _request.Abort(); } catch { }
        }

        private void Download(string url, string destDir, string version, long expectedSize, string expectedSha)
        {
            string part = "";
            try
            {
                Directory.CreateDirectory(destDir);
                string fileName = FileNameFromUrl(url, version);
                string final = Path.Combine(destDir, fileName);
                part = final + ".part";
                if (File.Exists(part)) File.Delete(part);

                _request = (HttpWebRequest)WebRequest.Create(url);
                _request.UserAgent = "OpenStarCloud-Desktop/" + AppInfo.Version;
                _request.Timeout = 30000;
                _request.ReadWriteTimeout = 60000;
                _request.AllowAutoRedirect = true;

                using (HttpWebResponse response = (HttpWebResponse)_request.GetResponse())
                using (Stream input = response.GetResponseStream())
                using (FileStream output = new FileStream(part, FileMode.Create, FileAccess.Write, FileShare.None))
                {
                    long total = response.ContentLength;
                    if (total <= 0) total = expectedSize;
                    byte[] buffer = new byte[64 * 1024];
                    long received = 0;
                    int n;
                    while ((n = input.Read(buffer, 0, buffer.Length)) > 0)
                    {
                        if (_cancel) throw new OperationCanceledException();
                        output.Write(buffer, 0, n);
                        received += n;
                        if (Progress != null) Progress(received, total);
                    }
                    output.Flush();
                    if (expectedSize > 0 && received != expectedSize)
                        throw new Exception("下载大小不一致（" + received + " / " + expectedSize + " 字节）");
                }

                if (_cancel) throw new OperationCanceledException();
                string actual = Sha256File(part);
                string expected = (expectedSha ?? "").Trim().ToLowerInvariant();
                if (expected.Length > 0 && actual != expected)
                {
                    try { File.Delete(part); } catch { }
                    throw new Exception("SHA256 校验失败（" + actual + "）");
                }
                if (File.Exists(final)) File.Delete(final);
                File.Move(part, final);
                Logger.Info("更新包下载并校验完成：" + final + "，sha256=" + actual);
                if (Completed != null) Completed(true, final, "");
            }
            catch (OperationCanceledException)
            {
                try { if (part.Length > 0 && File.Exists(part)) File.Delete(part); } catch { }
                Logger.Info("更新包下载已取消");
                if (Completed != null) Completed(false, "", "已取消下载。");
            }
            catch (Exception ex)
            {
                try { if (part.Length > 0 && File.Exists(part)) File.Delete(part); } catch { }
                Logger.Warn("更新包下载失败：" + ex.Message);
                if (Completed != null) Completed(false, "", ex.Message);
            }
        }

        public static string Sha256File(string path)
        {
            using (SHA256 sha = SHA256.Create())
            using (FileStream fs = File.OpenRead(path))
            {
                byte[] hash = sha.ComputeHash(fs);
                StringBuilder sb = new StringBuilder();
                for (int i = 0; i < hash.Length; i++) sb.Append(hash[i].ToString("x2"));
                return sb.ToString();
            }
        }

        private static string FileNameFromUrl(string url, string version)
        {
            string name = "";
            try
            {
                name = Uri.UnescapeDataString(new Uri(url).AbsolutePath);
                name = Path.GetFileName(name);
            }
            catch { }
            if (string.IsNullOrEmpty(name) || !name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
                name = "OpenStarCloud-Setup-" + version + ".exe";
            foreach (char c in Path.GetInvalidFileNameChars())
                name = name.Replace(c, '_');
            return name;
        }
    }
}
