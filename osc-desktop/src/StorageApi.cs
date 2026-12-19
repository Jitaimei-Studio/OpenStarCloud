using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;
using System.Threading;

namespace OpenStarCloud
{
    /// <summary>Admin token handling for the local OpenList API.</summary>
    internal static class AdminApi
    {
        public static string BaseUrl = "";
        public static string LastError = "";
        private static string _token = "";

        public static void SetBase(string url)
        {
            if (!string.Equals(BaseUrl, url, StringComparison.OrdinalIgnoreCase))
            {
                BaseUrl = url ?? "";
                _token = "";
            }
        }

        public static void ClearToken()
        {
            _token = "";
        }

        public static bool EnsureToken()
        {
            if (!string.IsNullOrEmpty(_token)) return true;
            if (string.IsNullOrEmpty(BaseUrl))
            {
                LastError = "服务未启动";
                return false;
            }
            string[] passwords = new string[] { AppInfo.AdminPassword, AppInfo.AdminPasswordLegacy };
            string lastMessage = "";
            for (int i = 0; i < passwords.Length; i++)
            {
                Dictionary<string, object> body = new Dictionary<string, object>();
                body["username"] = AppInfo.AdminUser;
                body["password"] = passwords[i];
                Dictionary<string, object> result = Http.Post(BaseUrl + "/api/auth/login", body, null);
                if (result == null)
                {
                    LastError = "连接服务失败：" + Http.LastError;
                    continue;
                }
                if (Json.GetInt(result, "code", 0) != 200)
                {
                    lastMessage = Json.GetString(result, "message", "密码可能已修改");
                    continue;
                }
                _token = Json.GetString(Json.GetDict(result, "data"), "token", "");
                if (!string.IsNullOrEmpty(_token)) return true;
                lastMessage = "未返回 token";
            }
            LastError = "管理员登录失败：" + lastMessage;
            return false;
        }

        public static Dictionary<string, object> Get(string path)
        {
            return Call("GET", path, null);
        }

        public static Dictionary<string, object> Post(string path, object body)
        {
            return Call("POST", path, body);
        }

        public static Dictionary<string, object> PostNoBody(string path)
        {
            return Call("POST", path, null);
        }

        private static Dictionary<string, object> Call(string method, string path, object body)
        {
            for (int attempt = 0; attempt < 2; attempt++)
            {
                if (!EnsureToken()) return null;
                Dictionary<string, object> result;
                if (method == "GET")
                {
                    result = Http.Get(BaseUrl + path, _token);
                }
                else if (body == null)
                {
                    result = Http.PostNoBody(BaseUrl + path, _token);
                }
                else
                {
                    result = Http.Post(BaseUrl + path, body, _token);
                }
                if (result == null)
                {
                    LastError = "请求失败：" + Http.LastError;
                    return null;
                }
                int code = Json.GetInt(result, "code", 0);
                if (code == 401)
                {
                    _token = "";
                    continue;
                }
                return result;
            }
            LastError = "管理员会话已失效，请重试";
            return null;
        }
    }

    internal sealed class DriverField
    {
        public string Name = "";
        public string Type = "string";
        public string DefaultValue = "";
        public string Options = "";
        public string Help = "";
        public bool Required;
        public bool Common;

        public string Label
        {
            get
            {
                string label = Name;
                switch (Name)
                {
                    case "root_folder_path": label = "根目录"; break;
                    case "directory_size": label = "统计目录大小"; break;
                    case "thumbnail": label = "生成缩略图"; break;
                    case "pdf_thumbnail": label = "PDF 缩略图"; break;
                    case "thumb_cache_folder": label = "缩略图缓存目录"; break;
                    case "thumb_concurrency": label = "缩略图并发数"; break;
                    case "video_thumb_pos": label = "视频缩略图位置"; break;
                    case "show_hidden": label = "显示隐藏文件"; break;
                    case "mkdir_perm": label = "新建目录权限"; break;
                    case "recycle_bin_path": label = "回收站目录"; break;
                    case "address": label = "服务器地址"; break;
                    case "username": label = "用户名"; break;
                    case "password": label = "密码 / 令牌"; break;
                    case "vendor": label = "服务商"; break;
                    case "tls_insecure_skip_verify": label = "跳过 TLS 校验"; break;
                    case "webdav_policy": label = "WebDAV 策略"; break;
                    case "web_proxy": label = "Web 代理"; break;
                    case "order_by": label = "排序字段"; break;
                    case "order_direction": label = "排序方向"; break;
                    case "extract_folder": label = "解压目录"; break;
                    case "disable_index": label = "禁用索引"; break;
                    case "enable_sign": label = "启用签名"; break;
                    case "seed_policy": label = "做种策略"; break;
                    case "cache_expiration": label = "缓存时间（分钟）"; break;
                    case "custom_cache_policies": label = "自定义缓存规则"; break;
                    case "down_proxy_url": label = "下载代理地址"; break;
                    case "disable_proxy_sign": label = "禁用代理签名"; break;
                    case "proxy_range": label = "Range 代理"; break;
                }
                return Strings.T(label);
            }
        }
    }

    internal sealed class DriverInfo
    {
        public string Name = "";
        public List<DriverField> Common = new List<DriverField>();
        public List<DriverField> Additional = new List<DriverField>();

        public string DisplayName
        {
            get
            {
                if (string.Equals(Name, "Local", StringComparison.OrdinalIgnoreCase)) return Strings.T("本地目录（Local）");
                if (Name.IndexOf("webdav", StringComparison.OrdinalIgnoreCase) >= 0) return Strings.T("WebDAV");
                if (string.Equals(Name, "123Pan", StringComparison.OrdinalIgnoreCase)) return Strings.T("123 云盘（123Pan）");
                if (string.Equals(Name, "115 Open", StringComparison.OrdinalIgnoreCase)) return Strings.T("115 开放平台（115 Open）");
                if (string.Equals(Name, "115 Cloud", StringComparison.OrdinalIgnoreCase)) return Strings.T("115 网盘（115 Cloud）");
                if (Name.IndexOf("aliyundrive", StringComparison.OrdinalIgnoreCase) >= 0) return "阿里云盘（" + Name + "）";
                if (Name.IndexOf("quark", StringComparison.OrdinalIgnoreCase) >= 0) return "夸克网盘（" + Name + "）";
                if (Name.IndexOf("baidu", StringComparison.OrdinalIgnoreCase) >= 0) return "百度网盘（" + Name + "）";
                if (Name.IndexOf("onedrive", StringComparison.OrdinalIgnoreCase) >= 0) return "OneDrive（" + Name + "）";
                if (string.Equals(Name, "S3", StringComparison.OrdinalIgnoreCase)) return Strings.T("S3 对象存储");
                return Name;
            }
        }

        public override string ToString()
        {
            return DisplayName;
        }
    }

    internal sealed class StorageInfo
    {
        public int Id;
        public string MountPath = "/";
        public string Driver = "";
        public int Order;
        public string Remark = "";
        public string Status = "";
        public bool Disabled;
        public bool ReadOnly;
        public string Capacity = "—";
        public Dictionary<string, object> Addition = new Dictionary<string, object>();
        public Dictionary<string, object> Raw = new Dictionary<string, object>();

        public string DriverLabel
        {
            get
            {
                for (int i = 0; i < StorageService.Drivers.Count; i++)
                {
                    if (string.Equals(StorageService.Drivers[i].Name, Driver, StringComparison.OrdinalIgnoreCase))
                        return StorageService.Drivers[i].DisplayName;
                }
                return Driver;
            }
        }
    }

    /// <summary>Desktop-side persistent flags keyed by storage id (read-only marker).</summary>
    internal static class DesktopStoragePrefs
    {
        private static readonly object Sync = new object();
        private static Dictionary<string, bool> _values;
        private static string PathFile
        {
            get { return Path.Combine(AppPaths.DataDir, "desktop-storage-prefs.json"); }
        }

        private static void Load()
        {
            if (_values != null) return;
            _values = new Dictionary<string, bool>();
            try
            {
                if (File.Exists(PathFile))
                {
                    Dictionary<string, object> root = Json.Parse(File.ReadAllText(PathFile, Encoding.UTF8)) as Dictionary<string, object>;
                    if (root != null)
                    {
                        foreach (KeyValuePair<string, object> kv in root)
                        {
                            try { _values[kv.Key] = Convert.ToBoolean(kv.Value); }
                            catch { }
                        }
                    }
                }
            }
            catch { }
        }

        public static bool Get(int id)
        {
            lock (Sync)
            {
                Load();
                bool value;
                return _values.TryGetValue(id.ToString(CultureInfo.InvariantCulture), out value) && value;
            }
        }

        public static void Set(int id, bool value)
        {
            lock (Sync)
            {
                Load();
                _values[id.ToString(CultureInfo.InvariantCulture)] = value;
                try
                {
                    Dictionary<string, object> root = new Dictionary<string, object>();
                    foreach (KeyValuePair<string, bool> kv in _values) root[kv.Key] = kv.Value;
                    File.WriteAllText(PathFile, Json.Pretty(root), new UTF8Encoding(false));
                }
                catch { }
            }
        }
    }

    /// <summary>Storage CRUD via /api/admin/storage/* with real driver schemas.</summary>
    internal static class StorageService
    {
        public static readonly List<DriverInfo> Drivers = new List<DriverInfo>();
        public static readonly List<StorageInfo> Storages = new List<StorageInfo>();
        public static bool DriversLoaded;
        public static bool StoragesLoaded;
        public static string LastError = "";

        public static bool LoadDrivers()
        {
            if (DriversLoaded && Drivers.Count > 0) return true;
            Drivers.Clear();
            Dictionary<string, object> result = AdminApi.Get("/api/admin/driver/list");
            if (result == null) { LastError = AdminApi.LastError; return false; }
            if (Json.GetInt(result, "code", 0) != 200)
            {
                LastError = Json.GetString(result, "message", "读取驱动列表失败");
                return false;
            }
            Dictionary<string, object> map = Json.GetDict(result, "data");
            foreach (KeyValuePair<string, object> kv in map)
            {
                Dictionary<string, object> info = kv.Value as Dictionary<string, object>;
                if (info == null) continue;
                DriverInfo driver = new DriverInfo();
                driver.Name = kv.Key;
                driver.Common = ParseFields(Json.GetArray(info, "common"), true);
                driver.Additional = ParseFields(Json.GetArray(info, "additional"), false);
                Drivers.Add(driver);
            }
            Drivers.Sort(CompareDrivers);
            DriversLoaded = Drivers.Count > 0;
            if (!DriversLoaded)
            {
                LastError = "驱动列表为空";
                return false;
            }
            return true;
        }

        private static int CompareDrivers(DriverInfo a, DriverInfo b)
        {
            int pa = DriverPriority(a.Name);
            int pb = DriverPriority(b.Name);
            if (pa != pb) return pa.CompareTo(pb);
            return string.Compare(a.DisplayName, b.DisplayName, StringComparison.CurrentCultureIgnoreCase);
        }

        private static int DriverPriority(string name)
        {
            if (string.Equals(name, "Local", StringComparison.OrdinalIgnoreCase)) return 0;
            if (name.IndexOf("webdav", StringComparison.OrdinalIgnoreCase) >= 0) return 1;
            if (string.Equals(name, "123Pan", StringComparison.OrdinalIgnoreCase)) return 2;
            if (string.Equals(name, "115 Open", StringComparison.OrdinalIgnoreCase)) return 3;
            if (string.Equals(name, "115 Cloud", StringComparison.OrdinalIgnoreCase)) return 4;
            return 10;
        }

        private static List<DriverField> ParseFields(object[] items, bool common)
        {
            List<DriverField> list = new List<DriverField>();
            for (int i = 0; i < items.Length; i++)
            {
                Dictionary<string, object> item = items[i] as Dictionary<string, object>;
                if (item == null) continue;
                DriverField f = new DriverField();
                f.Name = Json.GetString(item, "name", "");
                f.Type = Json.GetString(item, "type", "string");
                f.DefaultValue = Json.GetString(item, "default", "");
                f.Options = Json.GetString(item, "options", "");
                f.Help = Json.GetString(item, "help", "");
                f.Required = Json.GetBool(item, "required", false);
                f.Common = common;
                if (!string.IsNullOrEmpty(f.Name)) list.Add(f);
            }
            return list;
        }

        public static bool LoadStorages()
        {
            Storages.Clear();
            Dictionary<string, object> result = AdminApi.Get("/api/admin/storage/list?page=1&per_page=100");
            if (result == null) { LastError = AdminApi.LastError; return false; }
            if (Json.GetInt(result, "code", 0) != 200)
            {
                LastError = Json.GetString(result, "message", "读取存储列表失败");
                return false;
            }
            object[] content = Json.GetArray(Json.GetDict(result, "data"), "content");
            for (int i = 0; i < content.Length; i++)
            {
                Dictionary<string, object> item = content[i] as Dictionary<string, object>;
                if (item == null) continue;
                StorageInfo s = new StorageInfo();
                s.Id = Json.GetInt(item, "id", 0);
                s.MountPath = Json.GetString(item, "mount_path", "/");
                s.Driver = Json.GetString(item, "driver", "");
                s.Order = Json.GetInt(item, "order", 0);
                s.Remark = Json.GetString(item, "remark", "");
                s.Status = Json.GetString(item, "status", "");
                s.Disabled = Json.GetBool(item, "disabled", false);
                s.ReadOnly = DesktopStoragePrefs.Get(s.Id);
                s.Raw = item;
                string addition = Json.GetString(item, "addition", "");
                try
                {
                    Dictionary<string, object> parsed = Json.Parse(addition) as Dictionary<string, object>;
                    if (parsed != null) s.Addition = parsed;
                }
                catch { }
                Dictionary<string, object> details = Json.GetDict(item, "mount_details");
                long total = Json.GetLong(details, "total_space", 0);
                long used = Json.GetLong(details, "used_space", 0);
                long free = Json.GetLong(details, "free_space", 0);
                if (total > 0) s.Capacity = FormatBytes(used) + " / " + FormatBytes(total);
                else if (free > 0) s.Capacity = "可用 " + FormatBytes(free);
                Storages.Add(s);
            }
            Storages.Sort(delegate(StorageInfo a, StorageInfo b)
            {
                if (a.Order != b.Order) return a.Order.CompareTo(b.Order);
                return string.Compare(a.MountPath, b.MountPath, StringComparison.OrdinalIgnoreCase);
            });
            StoragesLoaded = true;
            return true;
        }

        public static bool HasMountPath(string mountPath, int excludeId)
        {
            for (int i = 0; i < Storages.Count; i++)
            {
                if (Storages[i].Id == excludeId) continue;
                if (string.Equals(Storages[i].MountPath, mountPath, StringComparison.OrdinalIgnoreCase)) return true;
            }
            return false;
        }

        public static bool HasEnabledStorage
        {
            get
            {
                for (int i = 0; i < Storages.Count; i++)
                {
                    if (!Storages[i].Disabled) return true;
                }
                return false;
            }
        }

        public static bool Create(DriverInfo driver, string mountPath, int order, string remark, bool readOnly,
            Dictionary<string, object> commonValues, Dictionary<string, object> additionValues, out int id)
        {
            id = 0;
            Dictionary<string, object> body = new Dictionary<string, object>();
            body["mount_path"] = mountPath;
            body["driver"] = driver.Name;
            body["order"] = order;
            body["remark"] = remark;
            body["disabled"] = false;
            body["addition"] = Json.Stringify(additionValues);
            body["readonly"] = readOnly;
            foreach (KeyValuePair<string, object> kv in commonValues) body[kv.Key] = kv.Value;

            Dictionary<string, object> result = AdminApi.Post("/api/admin/storage/create", body);
            if (result == null) { LastError = AdminApi.LastError; return false; }
            if (Json.GetInt(result, "code", 0) != 200)
            {
                LastError = Json.GetString(result, "message", "创建存储失败");
                return false;
            }
            id = Json.GetInt(Json.GetDict(result, "data"), "id", 0);
            if (id <= 0)
            {
                LastError = "创建存储成功但未返回 id";
                return false;
            }
            DesktopStoragePrefs.Set(id, readOnly);
            // Create auto-enables; ignore the "already enabled" response.
            AdminApi.PostNoBody("/api/admin/storage/enable?id=" + id);
            Thread.Sleep(250);
            LoadStorages();
            return true;
        }

        public static bool Update(StorageInfo existing, DriverInfo driver, string mountPath, int order, string remark,
            bool readOnly, bool disabled, Dictionary<string, object> commonValues, Dictionary<string, object> additionValues)
        {
            Dictionary<string, object> body = new Dictionary<string, object>();
            body["id"] = existing.Id;
            body["mount_path"] = mountPath;
            body["driver"] = driver.Name;
            body["order"] = order;
            body["remark"] = remark;
            body["disabled"] = disabled;
            body["addition"] = Json.Stringify(additionValues);
            body["readonly"] = readOnly;
            foreach (KeyValuePair<string, object> kv in commonValues) body[kv.Key] = kv.Value;

            Dictionary<string, object> result = AdminApi.Post("/api/admin/storage/update", body);
            if (result == null) { LastError = AdminApi.LastError; return false; }
            if (Json.GetInt(result, "code", 0) != 200)
            {
                LastError = Json.GetString(result, "message", "保存存储失败");
                return false;
            }
            DesktopStoragePrefs.Set(existing.Id, readOnly);
            if (!disabled)
            {
                AdminApi.PostNoBody("/api/admin/storage/load_all");
                Thread.Sleep(500);
            }
            LoadStorages();
            return true;
        }

        public static bool Delete(int id)
        {
            Dictionary<string, object> result = AdminApi.PostNoBody("/api/admin/storage/delete?id=" + id);
            if (result == null) { LastError = AdminApi.LastError; return false; }
            if (Json.GetInt(result, "code", 0) != 200)
            {
                LastError = Json.GetString(result, "message", "删除存储失败");
                return false;
            }
            Thread.Sleep(200);
            LoadStorages();
            return true;
        }

        public static bool Enable(int id)
        {
            Dictionary<string, object> result = AdminApi.PostNoBody("/api/admin/storage/enable?id=" + id);
            if (result == null) { LastError = AdminApi.LastError; return false; }
            int code = Json.GetInt(result, "code", 0);
            if (code != 200 && !string.Equals(Json.GetString(result, "message", ""), "this storage have enabled", StringComparison.OrdinalIgnoreCase))
            {
                LastError = Json.GetString(result, "message", "启用存储失败");
                return false;
            }
            Thread.Sleep(250);
            LoadStorages();
            return true;
        }

        public static bool Disable(int id)
        {
            Dictionary<string, object> result = AdminApi.PostNoBody("/api/admin/storage/disable?id=" + id);
            if (result == null) { LastError = AdminApi.LastError; return false; }
            if (Json.GetInt(result, "code", 0) != 200)
            {
                LastError = Json.GetString(result, "message", "禁用存储失败");
                return false;
            }
            Thread.Sleep(250);
            LoadStorages();
            return true;
        }

        public static bool ReloadAll()
        {
            Dictionary<string, object> result = AdminApi.PostNoBody("/api/admin/storage/load_all");
            if (result == null) { LastError = AdminApi.LastError; return false; }
            if (Json.GetInt(result, "code", 0) != 200)
            {
                LastError = Json.GetString(result, "message", "重新加载失败");
                return false;
            }
            Thread.Sleep(600);
            LoadStorages();
            return true;
        }

        public static string FormatBytes(long bytes)
        {
            if (bytes <= 0) return Strings.T("0 B");
            string[] units = new string[] { "B", "KB", "MB", "GB", "TB", "PB" };
            double value = bytes;
            int unit = 0;
            while (value >= 1024 && unit < units.Length - 1)
            {
                value /= 1024;
                unit++;
            }
            return value.ToString(value >= 100 ? "0" : "0.0", CultureInfo.InvariantCulture) + " " + units[unit];
        }
    }
}
