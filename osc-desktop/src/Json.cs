using System;
using System.Collections.Generic;
using System.Text;
using System.Web.Script.Serialization;

namespace OpenStarCloud
{
    /// <summary>Thin wrapper over JavaScriptSerializer plus dictionary helpers.</summary>
    internal static class Json
    {
        private static readonly JavaScriptSerializer Serializer = new JavaScriptSerializer();

        static Json()
        {
            Serializer.MaxJsonLength = 32 * 1024 * 1024;
            Serializer.RecursionLimit = 200;
        }

        public static object Parse(string text)
        {
            if (text == null) return null;
            if (text.Length > 0 && text[0] == '\uFEFF') text = text.Substring(1);
            return Serializer.DeserializeObject(text);
        }

        public static string Stringify(object value)
        {
            return Serializer.Serialize(value);
        }

        public static Dictionary<string, object> Dict(object value)
        {
            Dictionary<string, object> d = value as Dictionary<string, object>;
            if (d == null) d = new Dictionary<string, object>();
            return d;
        }

        public static object[] Array(object value)
        {
            object[] a = value as object[];
            if (a == null) a = new object[0];
            return a;
        }

        public static Dictionary<string, object> GetDict(Dictionary<string, object> d, string key)
        {
            if (d == null) return new Dictionary<string, object>();
            object v;
            if (!d.TryGetValue(key, out v)) return new Dictionary<string, object>();
            return Dict(v);
        }

        public static object[] GetArray(Dictionary<string, object> d, string key)
        {
            if (d == null) return new object[0];
            object v;
            if (!d.TryGetValue(key, out v)) return new object[0];
            return Array(v);
        }

        public static string GetString(Dictionary<string, object> d, string key, string fallback)
        {
            if (d == null) return fallback;
            object v;
            if (!d.TryGetValue(key, out v) || v == null) return fallback;
            return Convert.ToString(v);
        }

        public static int GetInt(Dictionary<string, object> d, string key, int fallback)
        {
            if (d == null) return fallback;
            object v;
            if (!d.TryGetValue(key, out v) || v == null) return fallback;
            try { return Convert.ToInt32(v); }
            catch { return fallback; }
        }

        public static long GetLong(Dictionary<string, object> d, string key, long fallback)
        {
            if (d == null) return fallback;
            object v;
            if (!d.TryGetValue(key, out v) || v == null) return fallback;
            try { return Convert.ToInt64(v); }
            catch { return fallback; }
        }

        public static bool GetBool(Dictionary<string, object> d, string key, bool fallback)
        {
            if (d == null) return fallback;
            object v;
            if (!d.TryGetValue(key, out v) || v == null) return fallback;
            try { return Convert.ToBoolean(v); }
            catch { return fallback; }
        }

        public static void Set(Dictionary<string, object> d, string key, object value)
        {
            if (d == null) return;
            if (d.ContainsKey(key)) d[key] = value;
            else d.Add(key, value);
        }

        /// <summary>Small, dependency-free pretty printer for the generated config.json.</summary>
        public static string Pretty(object value)
        {
            StringBuilder sb = new StringBuilder();
            PrettyWrite(sb, value, 0);
            return sb.ToString();
        }

        private static void PrettyWrite(StringBuilder sb, object value, int indent)
        {
            if (value == null) { sb.Append("null"); return; }
            Dictionary<string, object> d = value as Dictionary<string, object>;
            if (d != null)
            {
                if (d.Count == 0) { sb.Append("{}"); return; }
                sb.Append("{\n");
                int i = 0;
                foreach (KeyValuePair<string, object> kv in d)
                {
                    sb.Append(' ', (indent + 1) * 2);
                    sb.Append(Serializer.Serialize(kv.Key));
                    sb.Append(": ");
                    PrettyWrite(sb, kv.Value, indent + 1);
                    if (++i < d.Count) sb.Append(',');
                    sb.Append('\n');
                }
                sb.Append(' ', indent * 2);
                sb.Append('}');
                return;
            }
            object[] arr = value as object[];
            if (arr != null)
            {
                if (arr.Length == 0) { sb.Append("[]"); return; }
                sb.Append("[\n");
                for (int i = 0; i < arr.Length; i++)
                {
                    sb.Append(' ', (indent + 1) * 2);
                    PrettyWrite(sb, arr[i], indent + 1);
                    if (i + 1 < arr.Length) sb.Append(',');
                    sb.Append('\n');
                }
                sb.Append(' ', indent * 2);
                sb.Append(']');
                return;
            }
            sb.Append(Serializer.Serialize(value));
        }
    }
}
