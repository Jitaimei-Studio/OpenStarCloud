using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;

namespace OpenStarCloud
{
    /// <summary>Persisted update state: 24h auto check and 24h startup prompt throttling.</summary>
    internal sealed class UpdateState
    {
        public DateTime LastCheckUtc = DateTime.MinValue;
        public DateTime LastPromptUtc = DateTime.MinValue;
        public string LatestVersion = "";
        public int LatestCode;

        public bool HasChecked
        {
            get { return LastCheckUtc != DateTime.MinValue; }
        }

        public bool CanAutoCheck
        {
            get { return !HasChecked || (DateTime.UtcNow - LastCheckUtc) >= TimeSpan.FromHours(24); }
        }

        public bool CanPrompt
        {
            get { return LastPromptUtc == DateTime.MinValue || (DateTime.UtcNow - LastPromptUtc) >= TimeSpan.FromHours(24); }
        }

        public static UpdateState Load()
        {
            UpdateState state = new UpdateState();
            try
            {
                if (!File.Exists(AppPaths.UpdateStateFile)) return state;
                string text = File.ReadAllText(AppPaths.UpdateStateFile, Encoding.UTF8);
                Dictionary<string, object> d = Json.Parse(text) as Dictionary<string, object>;
                if (d == null) return state;
                state.LastCheckUtc = ReadTime(d, "lastCheckUtc");
                state.LastPromptUtc = ReadTime(d, "lastPromptUtc");
                state.LatestVersion = Json.GetString(d, "latestVersion", "");
                state.LatestCode = Json.GetInt(d, "latestCode", 0);
            }
            catch (Exception ex)
            {
                Logger.Warn("读取更新状态失败：" + ex.Message);
            }
            return state;
        }

        public void Save()
        {
            try
            {
                Dictionary<string, object> d = new Dictionary<string, object>();
                d["lastCheckUtc"] = LastCheckUtc == DateTime.MinValue ? "" : LastCheckUtc.ToString("o", CultureInfo.InvariantCulture);
                d["lastPromptUtc"] = LastPromptUtc == DateTime.MinValue ? "" : LastPromptUtc.ToString("o", CultureInfo.InvariantCulture);
                d["latestVersion"] = LatestVersion;
                d["latestCode"] = LatestCode;
                File.WriteAllText(AppPaths.UpdateStateFile, Json.Stringify(d), new UTF8Encoding(false));
            }
            catch (Exception ex)
            {
                Logger.Warn("保存更新状态失败：" + ex.Message);
            }
        }

        private static DateTime ReadTime(Dictionary<string, object> d, string key)
        {
            string text = Json.GetString(d, key, "");
            if (string.IsNullOrEmpty(text)) return DateTime.MinValue;
            DateTime value;
            if (DateTime.TryParse(text, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out value))
                return value.ToUniversalTime();
            return DateTime.MinValue;
        }
    }
}
