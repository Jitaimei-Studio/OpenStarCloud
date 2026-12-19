using System;
using System.Collections.Generic;
using System.Text;
using System.Threading;

namespace OpenStarCloud
{
    internal sealed class UpdateInfo
    {
        public bool Ok;
        public string Message = "";
        public string Version = "";
        public int VersionCode;
        public long Size;
        public string Sha256 = "";
        public string DownloadUrl = "";
        public string[] Notes = new string[0];
        public string Source = "";
        public DateTime CheckedAt;
        public bool IsNewer;
        public string CurrentVersion = AppInfo.Version;
        public int CurrentCode;

        public string NotesText
        {
            get
            {
                StringBuilder sb = new StringBuilder();
                for (int i = 0; i < Notes.Length; i++)
                {
                    if (sb.Length > 0) sb.Append('\n');
                    sb.Append("· ").Append(Notes[i]);
                }
                return sb.ToString();
            }
        }
    }

    /// <summary>
    /// Windows update check. It uses the same HTTPS -> HTTP API chain as Android,
    /// then falls back to the Windows-specific latest-win.json on Star.
    /// Android API responses (APK) are skipped on purpose.
    /// </summary>
    internal static class UpdateChecker
    {
        private const string ApiHttps = "https://oscupdate.jitaimei.top/api/latest-win";
        private const string ApiHttp = "http://oscupdate.jitaimei.top/api/latest-win";
        private const string StaticWin =
            "https://star.jitaimei.top/p/%E6%8A%95%E7%A8%BF%E5%88%B0%E6%98%9F%E8%BE%B0%E7%BD%91%E7%9B%984.0/OpenStarCloud%E6%B5%8B%E8%AF%95/desktop/latest/latest-win.json?sign=REDACTED&v=0.1.4";

        public static void CheckAsync(Action<UpdateInfo> callback)
        {
            Thread t = new Thread(new ThreadStart(delegate { callback(Check()); }));
            t.IsBackground = true;
            t.Name = "osc-update-check";
            t.Start();
        }

        public static UpdateInfo Check()
        {
            UpdateInfo result = new UpdateInfo();
            int currentCode = TestMode.UpdateCurrentCode > 0 ? TestMode.UpdateCurrentCode : AppInfo.VersionCode;
            string currentVersion = string.IsNullOrEmpty(TestMode.UpdateCurrentVersion) ? AppInfo.Version : TestMode.UpdateCurrentVersion;
            result.CurrentCode = currentCode;
            result.CurrentVersion = currentVersion;
            result.CheckedAt = DateTime.Now;

            List<string> sources = new List<string>();
            List<string> labels = new List<string>();
            if (!string.IsNullOrEmpty(TestMode.UpdateManifest))
            {
                sources.Add(TestMode.UpdateManifest);
                labels.Add("本地测试清单");
            }
            sources.Add(ApiHttps); labels.Add("HTTPS API");
            sources.Add(ApiHttp); labels.Add("HTTP API");
            sources.Add(StaticWin); labels.Add("Star 静态清单");

            string lastError = "";
            for (int i = 0; i < sources.Count; i++)
            {
                string url = sources[i];
                string error;
                string text = Http.GetRaw(url, 12000, out error);
                if (string.IsNullOrEmpty(text))
                {
                    lastError = labels[i] + "：" + (string.IsNullOrEmpty(error) ? "无响应" : error);
                    continue;
                }
                try
                {
                    Dictionary<string, object> root = Json.Parse(text) as Dictionary<string, object>;
                    if (root == null)
                    {
                        lastError = labels[i] + "：返回不是 JSON";
                        continue;
                    }
                    Dictionary<string, object> data = Json.GetDict(root, "data");
                    if (data.Count == 0) data = root;

                    string platform = Json.GetString(data, "platform", "");
                    string fileName = Json.GetString(data, "fileName", "");
                    string download = Json.GetString(data, "downloadUrl", "");
                    if (platform.IndexOf("android", StringComparison.OrdinalIgnoreCase) >= 0
                        || fileName.EndsWith(".apk", StringComparison.OrdinalIgnoreCase)
                        || download.EndsWith(".apk", StringComparison.OrdinalIgnoreCase)
                        || download.IndexOf(".apk?", StringComparison.OrdinalIgnoreCase) > 0)
                    {
                        lastError = labels[i] + "：返回的是安卓 APK 清单";
                        continue;
                    }

                    int code = Json.GetInt(data, "versionCode", 0);
                    string version = Json.GetString(data, "version", "");
                    if (code <= 0 || string.IsNullOrEmpty(version) || string.IsNullOrEmpty(download))
                    {
                        lastError = labels[i] + "：清单缺少 version/versionCode/downloadUrl";
                        continue;
                    }

                    result.Ok = true;
                    result.Version = version;
                    result.VersionCode = code;
                    result.Size = Json.GetLong(data, "size", 0);
                    result.Sha256 = Json.GetString(data, "sha256", "").Trim().ToLowerInvariant();
                    result.DownloadUrl = download;
                    result.Notes = ReadNotes(data);
                    result.Source = labels[i];
                    result.IsNewer = code > currentCode;
                    if (result.IsNewer)
                        result.Message = "发现新版本 " + version + "（当前桌面版 " + currentVersion + "）。";
                    else if (code == currentCode)
                        result.Message = "当前桌面版 " + currentVersion + " 已是最新版本。";
                    else
                        result.Message = "当前桌面版 " + currentVersion + " 比清单版本更新。";
                    return result;
                }
                catch (Exception ex)
                {
                    lastError = labels[i] + "：" + ex.Message;
                }
            }

            result.Ok = false;
            result.Message = "检查更新失败：" + (lastError.Length > 0 ? lastError : "网络不可用");
            return result;
        }

        private static string[] ReadNotes(Dictionary<string, object> data)
        {
            // 0.1.8 manifest: "notes": { "zh": [...], "en": [...] }
            Dictionary<string, object> localized = Json.GetDict(data, "notes");
            if (localized.Count > 0)
            {
                string key = Strings.IsEnglish ? "en" : "zh";
                object[] selected = Json.GetArray(localized, key);
                if (selected != null && selected.Length > 0)
                {
                    string[] notes = new string[selected.Length];
                    for (int i = 0; i < selected.Length; i++) notes[i] = Convert.ToString(selected[i]);
                    return notes;
                }
            }

            object[] arr = Json.GetArray(data, "notes");
            if (arr != null && arr.Length > 0)
            {
                string[] notes = new string[arr.Length];
                for (int i = 0; i < arr.Length; i++) notes[i] = Convert.ToString(arr[i]);
                return notes;
            }
            string one = Json.GetString(data, "notes", "");
            if (string.IsNullOrEmpty(one)) return new string[0];
            return one.Replace("\r", "").Split(new char[] { '\n' }, StringSplitOptions.RemoveEmptyEntries);
        }
    }
}
