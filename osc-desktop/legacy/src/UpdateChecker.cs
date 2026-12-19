using System;
using System.Collections.Generic;
using System.Text;
using System.Threading;

namespace OpenStarCloud.Legacy
{
    internal sealed class UpdateInfo
    {
        public bool Ok;
        public string Message = "";
        public string Version = "";
        public int VersionCode;
        public long Size;
        public string Sha256 = "";
        public string Url = "";
        public string[] Notes = new string[0];
        public string Source = "";
        public bool IsNewer;
        public string CurrentVersion = AppInfo.ClientVersion;
        public int CurrentCode = AppInfo.VersionCode;

        public string NotesText
        {
            get
            {
                if (Notes.Length == 0) return Strings.T("update.noNotes");
                StringBuilder sb = new StringBuilder();
                for (int i = 0; i < Notes.Length; i++)
                {
                    if (sb.Length > 0) sb.Append("\r\n");
                    sb.Append("· ").Append(Notes[i]);
                }
                return sb.ToString();
            }
        }
    }

    internal sealed class UpdateEventArgs : EventArgs
    {
        public readonly UpdateInfo Info;
        public UpdateEventArgs(UpdateInfo info)
        {
            Info = info;
        }
    }

    /// <summary>
    /// Legacy update check: HTTP API -> HTTP static manifest -> Star static manifest.
    /// Deliberately plain HTTP first: old machines (Windows 2000/XP) may not have TLS 1.2.
    /// Separate manifest from the 0.1.x desktop line on purpose.
    /// </summary>
    internal static class UpdateChecker
    {
        public const string ApiHttp = "http://oscupdate.jitaimei.top/api/latest-win-legacy";
        public const string StaticJson = "http://oscupdate.jitaimei.top/latest-win-legacy.json";
        /// <summary>Star drive static manifest, same shape as the Android client's fallback.</summary>
        public const string StarJson = "https://star.jitaimei.top/p/%E6%8A%95%E7%A8%BF%E5%88%B0%E6%98%9F%E8%BE%B0%E7%BD%91%E7%9B%984.0/OpenStarCloud%E6%B5%8B%E8%AF%95/desktop/latest/latest-win-legacy.json?sign=REDACTED&v=0.2.8";

        public static void CheckAsync(EventHandler<UpdateEventArgs> callback)
        {
            Thread thread = new Thread(delegate()
            {
                UpdateInfo info = Check();
                if (callback != null) callback(null, new UpdateEventArgs(info));
            });
            thread.IsBackground = true;
            thread.Name = "osc-legacy-update";
            thread.Start();
        }

        public static UpdateInfo Check()
        {
            UpdateInfo result = new UpdateInfo();
            result.CurrentCode = AppInfo.VersionCode;
            result.CurrentVersion = AppInfo.ClientVersion;

            List<string> sources = new List<string>();
            List<string> labels = new List<string>();

            string test = Environment.GetEnvironmentVariable("OSC_LEGACY_UPDATE_URL");
            if (!string.IsNullOrEmpty(test))
            {
                sources.Add(test);
                labels.Add(Strings.T("update.sourceTest"));
            }

            sources.Add(ApiHttp);
            labels.Add(Strings.T("update.sourceHttp"));
            sources.Add(StaticJson);
            labels.Add(Strings.T("update.sourceStatic"));
            sources.Add(StarJson);
            labels.Add(Strings.T("update.sourceStar"));

            string lastError = "";

            for (int i = 0; i < sources.Count; i++)
            {
                string error;
                string text = Http.GetRaw(sources[i], 12000, out error);
                if (string.IsNullOrEmpty(text))
                {
                    AppendError(ref lastError, labels[i],
                        string.IsNullOrEmpty(error) ? Strings.T("update.noResponse") : error);
                    continue;
                }
                try
                {
                    Dictionary<string, object> root = Json.Parse(text) as Dictionary<string, object>;
                    if (root == null)
                    {
                        AppendError(ref lastError, labels[i], Strings.T("update.notJson"));
                        continue;
                    }
                    Dictionary<string, object> data = Json.GetDict(root, "data");
                    if (data.Count == 0) data = root;

                    int code = Json.GetInt(data, "versionCode", 0);
                    string version = Json.GetString(data, "version", "");
                    string url = Json.GetString(data, "url", "");
                    if (string.IsNullOrEmpty(url)) url = Json.GetString(data, "downloadUrl", "");
                    if (code <= 0 || version.Length == 0 || url.Length == 0)
                    {
                        AppendError(ref lastError, labels[i], Strings.T("update.badManifest"));
                        continue;
                    }

                    result.Ok = true;
                    result.Version = version;
                    result.VersionCode = code;
                    result.Size = Json.GetLong(data, "size", 0);
                    result.Sha256 = Json.GetString(data, "sha256", "").Trim().ToLowerInvariant();
                    result.Url = url;
                    result.Notes = ReadNotes(data);
                    result.Source = labels[i];
                    result.IsNewer = code > result.CurrentCode;
                    if (result.IsNewer)
                        result.Message = Strings.Format("update.newer", version, result.CurrentVersion);
                    else if (code == result.CurrentCode)
                        result.Message = Strings.T("update.isLatest");
                    else
                        result.Message = Strings.T("update.isAhead");
                    return result;
                }
                catch (Exception ex)
                {
                    AppendError(ref lastError, labels[i], ex.Message);
                }
            }

            result.Ok = false;
            result.Message = Strings.T("update.failed") + lastError;
            return result;
        }

        /// <summary>Keeps every failed source (name + reason) in the final message.</summary>
        private static void AppendError(ref string lastError, string label, string error)
        {
            if (lastError.Length > 0) lastError += "\r\n";
            lastError += label + "：" + error;
        }

        private static string[] ReadNotes(Dictionary<string, object> data)
        {
            string primary = Strings.IsChinese ? "notes" : "notesEn";
            string fallback = Strings.IsChinese ? "notesEn" : "notes";

            string[] notes = ReadArray(data, primary);
            if (notes.Length > 0) return notes;
            return ReadArray(data, fallback);
        }

        private static string[] ReadArray(Dictionary<string, object> data, string key)
        {
            object[] items = Json.GetArray(data, key);
            if (items.Length == 0) return new string[0];
            string[] notes = new string[items.Length];
            for (int i = 0; i < items.Length; i++)
            {
                notes[i] = Convert.ToString(items[i]);
            }
            return notes;
        }
    }
}
