using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

namespace OpenStarCloud.Legacy
{
    /// <summary>Dependency-free JSON reader/writer (System.Web.Extensions is not available on .NET 2.0).</summary>
    internal static class Json
    {
        public static object Parse(string text)
        {
            if (text == null) return null;
            if (text.Length > 0 && text[0] == '\uFEFF') text = text.Substring(1);
            Parser parser = new Parser(text);
            object value = parser.ParseValue();
            parser.SkipWhite();
            return value;
        }

        public static string Stringify(object value)
        {
            StringBuilder sb = new StringBuilder();
            Write(sb, value);
            return sb.ToString();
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
            return Convert.ToString(v, CultureInfo.InvariantCulture);
        }

        public static int GetInt(Dictionary<string, object> d, string key, int fallback)
        {
            if (d == null) return fallback;
            object v;
            if (!d.TryGetValue(key, out v) || v == null) return fallback;
            try { return Convert.ToInt32(v, CultureInfo.InvariantCulture); }
            catch { return fallback; }
        }

        public static long GetLong(Dictionary<string, object> d, string key, long fallback)
        {
            if (d == null) return fallback;
            object v;
            if (!d.TryGetValue(key, out v) || v == null) return fallback;
            try { return Convert.ToInt64(v, CultureInfo.InvariantCulture); }
            catch { return fallback; }
        }

        public static bool GetBool(Dictionary<string, object> d, string key, bool fallback)
        {
            if (d == null) return fallback;
            object v;
            if (!d.TryGetValue(key, out v) || v == null) return fallback;
            if (v is bool) return (bool)v;
            string s = Convert.ToString(v, CultureInfo.InvariantCulture);
            return string.Equals(s, "true", StringComparison.OrdinalIgnoreCase) || s == "1";
        }

        public static void Set(Dictionary<string, object> d, string key, object value)
        {
            if (d == null) return;
            if (d.ContainsKey(key)) d[key] = value;
            else d.Add(key, value);
        }

        private static void Write(StringBuilder sb, object value)
        {
            if (value == null)
            {
                sb.Append("null");
                return;
            }
            string s = value as string;
            if (s != null)
            {
                WriteString(sb, s);
                return;
            }
            if (value is bool)
            {
                sb.Append((bool)value ? "true" : "false");
                return;
            }
            if (value is int || value is long || value is short || value is byte)
            {
                sb.Append(Convert.ToInt64(value, CultureInfo.InvariantCulture).ToString(CultureInfo.InvariantCulture));
                return;
            }
            if (value is float || value is double || value is decimal)
            {
                sb.Append(Convert.ToDouble(value, CultureInfo.InvariantCulture).ToString("R", CultureInfo.InvariantCulture));
                return;
            }
            Dictionary<string, object> map = value as Dictionary<string, object>;
            if (map != null)
            {
                sb.Append('{');
                bool first = true;
                foreach (KeyValuePair<string, object> kv in map)
                {
                    if (!first) sb.Append(',');
                    first = false;
                    WriteString(sb, kv.Key);
                    sb.Append(':');
                    Write(sb, kv.Value);
                }
                sb.Append('}');
                return;
            }
            object[] array = value as object[];
            if (array != null)
            {
                sb.Append('[');
                for (int i = 0; i < array.Length; i++)
                {
                    if (i > 0) sb.Append(',');
                    Write(sb, array[i]);
                }
                sb.Append(']');
                return;
            }
            WriteString(sb, Convert.ToString(value, CultureInfo.InvariantCulture));
        }

        private static void WriteString(StringBuilder sb, string s)
        {
            sb.Append('"');
            for (int i = 0; i < s.Length; i++)
            {
                char c = s[i];
                switch (c)
                {
                    case '"': sb.Append("\\\""); break;
                    case '\\': sb.Append("\\\\"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\t': sb.Append("\\t"); break;
                    case '\b': sb.Append("\\b"); break;
                    case '\f': sb.Append("\\f"); break;
                    default:
                        if (c < ' ') sb.Append("\\u").Append(((int)c).ToString("x4"));
                        else sb.Append(c);
                        break;
                }
            }
            sb.Append('"');
        }

        private sealed class Parser
        {
            private readonly string _text;
            private int _pos;

            public Parser(string text)
            {
                _text = text;
            }

            public void SkipWhite()
            {
                while (_pos < _text.Length)
                {
                    char c = _text[_pos];
                    if (c == ' ' || c == '\t' || c == '\r' || c == '\n') _pos++;
                    else break;
                }
            }

            public object ParseValue()
            {
                SkipWhite();
                if (_pos >= _text.Length) throw new FormatException("JSON 结束");
                char c = _text[_pos];
                if (c == '{') return ParseObject();
                if (c == '[') return ParseArray();
                if (c == '"') return ParseString();
                if (c == 't') { Expect("true"); return true; }
                if (c == 'f') { Expect("false"); return false; }
                if (c == 'n') { Expect("null"); return null; }
                return ParseNumber();
            }

            private Dictionary<string, object> ParseObject()
            {
                Dictionary<string, object> map = new Dictionary<string, object>();
                _pos++;
                SkipWhite();
                if (_pos < _text.Length && _text[_pos] == '}') { _pos++; return map; }
                while (true)
                {
                    SkipWhite();
                    string key = ParseString();
                    SkipWhite();
                    if (_pos >= _text.Length || _text[_pos] != ':') throw new FormatException("JSON 缺少冒号");
                    _pos++;
                    map[key] = ParseValue();
                    SkipWhite();
                    if (_pos >= _text.Length) throw new FormatException("JSON 对象未结束");
                    char c = _text[_pos];
                    _pos++;
                    if (c == ',') continue;
                    if (c == '}') return map;
                    throw new FormatException("JSON 对象格式错误");
                }
            }

            private object[] ParseArray()
            {
                List<object> list = new List<object>();
                _pos++;
                SkipWhite();
                if (_pos < _text.Length && _text[_pos] == ']') { _pos++; return list.ToArray(); }
                while (true)
                {
                    list.Add(ParseValue());
                    SkipWhite();
                    if (_pos >= _text.Length) throw new FormatException("JSON 数组未结束");
                    char c = _text[_pos];
                    _pos++;
                    if (c == ',') continue;
                    if (c == ']') return list.ToArray();
                    throw new FormatException("JSON 数组格式错误");
                }
            }

            private string ParseString()
            {
                if (_pos >= _text.Length || _text[_pos] != '"') throw new FormatException("JSON 缺少字符串");
                _pos++;
                StringBuilder sb = new StringBuilder();
                while (_pos < _text.Length)
                {
                    char c = _text[_pos++];
                    if (c == '"') return sb.ToString();
                    if (c != '\\')
                    {
                        sb.Append(c);
                        continue;
                    }
                    if (_pos >= _text.Length) break;
                    char e = _text[_pos++];
                    switch (e)
                    {
                        case '"': sb.Append('"'); break;
                        case '\\': sb.Append('\\'); break;
                        case '/': sb.Append('/'); break;
                        case 'b': sb.Append('\b'); break;
                        case 'f': sb.Append('\f'); break;
                        case 'n': sb.Append('\n'); break;
                        case 'r': sb.Append('\r'); break;
                        case 't': sb.Append('\t'); break;
                        case 'u':
                            if (_pos + 4 > _text.Length) throw new FormatException("JSON 转义错误");
                            sb.Append((char)int.Parse(_text.Substring(_pos, 4), NumberStyles.HexNumber, CultureInfo.InvariantCulture));
                            _pos += 4;
                            break;
                        default: throw new FormatException("JSON 转义错误");
                    }
                }
                throw new FormatException("JSON 字符串未结束");
            }

            private object ParseNumber()
            {
                int start = _pos;
                while (_pos < _text.Length)
                {
                    char c = _text[_pos];
                    if ((c >= '0' && c <= '9') || c == '-' || c == '+' || c == '.' || c == 'e' || c == 'E') _pos++;
                    else break;
                }
                string s = _text.Substring(start, _pos - start);
                long l;
                if (s.IndexOf('.') < 0 && s.IndexOf('e') < 0 && s.IndexOf('E') < 0
                    && long.TryParse(s, NumberStyles.Integer, CultureInfo.InvariantCulture, out l))
                    return l;
                double d;
                if (double.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out d)) return d;
                throw new FormatException("JSON 数字格式错误");
            }

            private void Expect(string word)
            {
                if (string.CompareOrdinal(_text, _pos, word, 0, word.Length) != 0)
                    throw new FormatException("JSON 关键字错误");
                _pos += word.Length;
            }
        }
    }
}
