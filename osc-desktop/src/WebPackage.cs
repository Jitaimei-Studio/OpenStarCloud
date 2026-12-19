using System;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Text;

namespace OpenStarCloud
{
    /// <summary>
    /// Extracts the embedded web bundle into %LOCALAPPDATA%\OpenStarCloud\web on first run
    /// (and again after every upgrade). No network access is ever used.
    /// </summary>
    internal static class WebPackage
    {
        private const string ResourceName = "OpenStarCloud.Resources.web.oscpack";
        private const string MarkerName = ".osc_pkg";

        public static void EnsureExtracted()
        {
            string webRoot = AppPaths.WebDir;
            string markerPath = Path.Combine(webRoot, MarkerName);
            string stamp = BuildStamp();

            try
            {
                if (Directory.Exists(webRoot)
                    && File.Exists(Path.Combine(webRoot, "index.html"))
                    && File.Exists(Path.Combine(webRoot, "compat", "index.html"))
                    && File.Exists(markerPath)
                    && string.Equals(File.ReadAllText(markerPath, Encoding.UTF8).Trim(), stamp, StringComparison.Ordinal))
                {
                    Logger.Info("前端资源已就绪（无需解压）");
                    return;
                }
            }
            catch { }

            Logger.Info("正在释放前端资源到 " + webRoot);
            try
            {
                if (Directory.Exists(webRoot))
                {
                    try { Directory.Delete(webRoot, true); }
                    catch (Exception ex) { Logger.Warn("清理旧前端目录失败：" + ex.Message); }
                }
                Directory.CreateDirectory(webRoot);

                Assembly asm = Assembly.GetExecutingAssembly();
                using (Stream stream = asm.GetManifestResourceStream(ResourceName))
                {
                    if (stream == null)
                    {
                        throw new InvalidOperationException("安装包内缺少前端资源（" + ResourceName + "）");
                    }
                    using (BinaryReader reader = new BinaryReader(stream, Encoding.UTF8))
                    {
                        byte[] magic = reader.ReadBytes(6);
                        if (magic.Length != 6 || Encoding.ASCII.GetString(magic) != "OSCPK1")
                        {
                            throw new InvalidDataException("前端资源包格式不正确");
                        }
                        int count = reader.ReadInt32();
                        string rootFull = Path.GetFullPath(webRoot).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
                        long written = 0;
                        for (int i = 0; i < count; i++)
                        {
                            int pathLength = reader.ReadUInt16();
                            string relative = Encoding.UTF8.GetString(reader.ReadBytes(pathLength));
                            long originalLength = reader.ReadInt64();
                            long compressedLength = reader.ReadInt64();
                            byte[] compressed = reader.ReadBytes((int)compressedLength);

                            string full = Path.GetFullPath(Path.Combine(webRoot, relative.Replace('/', Path.DirectorySeparatorChar)));
                            if (!full.StartsWith(rootFull, StringComparison.OrdinalIgnoreCase))
                            {
                                throw new InvalidDataException("前端资源包含非法路径：" + relative);
                            }
                            string dir = Path.GetDirectoryName(full);
                            if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);

                            using (MemoryStream input = new MemoryStream(compressed, false))
                            using (DeflateStream deflate = new DeflateStream(input, CompressionMode.Decompress))
                            using (FileStream output = new FileStream(full, FileMode.Create, FileAccess.Write, FileShare.None))
                            {
                                byte[] buffer = new byte[81920];
                                int read;
                                while ((read = deflate.Read(buffer, 0, buffer.Length)) > 0)
                                {
                                    output.Write(buffer, 0, read);
                                }
                            }
                            written += originalLength;
                        }
                        Logger.Info("前端资源释放完成：" + count + " 个文件，" + (written / 1024) + " KB");
                    }
                }

                File.WriteAllText(markerPath, stamp, new UTF8Encoding(false));
            }
            catch (Exception ex)
            {
                Logger.Error("释放前端资源失败：" + ex);
                throw;
            }
        }

        private static string BuildStamp()
        {
            long ticks = 0;
            try { ticks = File.GetLastWriteTimeUtc(AppPaths.ExePath).Ticks; }
            catch { }
            long length = 0;
            try { length = new FileInfo(AppPaths.ExePath).Length; }
            catch { }
            return AppInfo.Version + "|" + ticks + "|" + length;
        }
    }
}
