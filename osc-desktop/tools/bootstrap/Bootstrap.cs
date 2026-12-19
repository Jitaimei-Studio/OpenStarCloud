using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace OpenStarCloudBootstrap
{
    /// <summary>
    /// Native-looking WinForms bootstrap for the Inno inner setup.
    /// The outer exe requires administrator, extracts the embedded ZIP to
    /// %ProgramData%\OpenStarCloud\setup, verifies inner/bin SHA256, then starts
    /// the inner setup with TEMP/TMP and /TEMP. Compiled with .NET 2.0 csc so a
    /// clean Windows 7 can run it before .NET 4.0 is installed.
    /// </summary>
    internal static class Program
    {
        private const string InnerName = "OpenStarCloud-0.1.7-inner.exe";
        private const string ResourceName = "OpenStarCloudBootstrap.payload.zip";
        private const string Version = "0.1.7";

        [STAThread]
        private static int Main(string[] args)
        {
            bool extractOnly = HasArg(args, "--extract-only");
            string testDir = GetArg(args, "--test-dir");

            if (extractOnly && !string.IsNullOrEmpty(testDir))
            {
                // Build-machine validation path (no admin, no UI).
                return Run(null, testDir, true);
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            bool zh = IsChinese();
            BootstrapForm form = new BootstrapForm(zh);
            int result = 2;
            form.Shown += delegate
            {
                Thread t = new Thread(delegate()
                {
                    result = Run(form, null, false);
                    form.SafeFinish(result);
                });
                t.IsBackground = true;
                t.Name = "osc-bootstrap";
                t.Start();
            };
            Application.Run(form);

            if (result == 0)
            {
                try
                {
                    StartInner(form.SetupDir, form.Zh);
                }
                catch (Exception ex)
                {
                    form.SafeFail((form.Zh ? "启动安装向导失败：" : "Failed to start setup: ") + ex.Message);
                    result = 2;
                }
            }
            return result;
        }

        private static int Run(BootstrapForm form, string overrideDir, bool extractOnly)
        {
            string root;
            string dir;
            string log;
            if (!string.IsNullOrEmpty(overrideDir))
            {
                root = Path.GetDirectoryName(overrideDir);
                dir = overrideDir;
                log = Path.Combine(root, "install.log");
            }
            else
            {
                root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "OpenStarCloud");
                dir = Path.Combine(root, "setup");
                log = Path.Combine(root, "install.log");
            }
            if (form != null) form.SetupDir = dir;

            try
            {
                Report(form, "正在创建解压目录…", "Preparing extract folder…", 3);
                if (!Prepare(dir))
                {
                    Fail(form, "无法写入安装目录：" + dir +
                        "\r\n\r\n请检查管理员权限、安全软件（杀毒/勒索防护）或磁盘权限。" +
                        "\r\n\r\nCannot write install folder. Check administrator rights, security software or disk permissions.");
                    return 2;
                }
                Log(log, "bootstrap=" + Version + " dir=" + dir + " lang=" + (form != null && form.Zh ? "zh" : "en"));
                Log(log, "dotnet=" + Environment.Version + " os=" + Environment.OSVersion.VersionString);

                CommandCheck(form);
                ExtractPayload(form, dir, log);
                CommandCheck(form);
                VerifyFiles(form, dir, log);
                Report(form, "安装程序准备完成。", "Setup is ready.", 100);
                Log(log, "extract=ok");
                if (extractOnly) return 0;
                return 0;
            }
            catch (CanceledException)
            {
                Log(log, "canceled=1");
                return 1;
            }
            catch (Exception ex)
            {
                Log(log, "error=" + ex);
                Fail(form, "无法准备安装程序：\r\n" + ex.Message +
                    "\r\n\r\n请检查磁盘空间、安全软件拦截或安装目录权限。" +
                    "\r\n\r\nSetup preparation failed:\r\n" + ex.Message +
                    "\r\n\r\nCheck free disk space, security software or folder permissions.");
                return 2;
            }
        }

        private static bool Prepare(string dir)
        {
            try
            {
                Directory.CreateDirectory(dir);
                string probe = Path.Combine(dir, ".osc_write_test");
                using (FileStream fs = new FileStream(probe, FileMode.Create, FileAccess.Write))
                    fs.WriteByte(1);
                File.Delete(probe);
                return true;
            }
            catch { return false; }
        }

        private static void ExtractPayload(BootstrapForm form, string dir, string log)
        {
            string zipPath = Path.Combine(dir, "payload.zip");
            Assembly asm = Assembly.GetExecutingAssembly();
            Stream resource = asm.GetManifestResourceStream(ResourceName);
            if (resource == null) throw new InvalidOperationException("Embedded payload not found.");
            long total = resource.Length;
            long done = 0;

            using (FileStream fs = new FileStream(zipPath, FileMode.Create, FileAccess.Write))
            {
                byte[] buffer = new byte[65536];
                int read;
                while ((read = resource.Read(buffer, 0, buffer.Length)) > 0)
                {
                    CommandCheck(form);
                    fs.Write(buffer, 0, read);
                    done += read;
                    if (total > 0)
                        Report(form, "正在读取安装包… " + (done / (1024 * 1024)) + " / " + (total / (1024 * 1024)) + " MiB",
                            "Reading package… " + (done / (1024 * 1024)) + " / " + (total / (1024 * 1024)) + " MiB",
                            (int)(3 + done * 32 / total));
                }
            }
            resource.Close();
            Log(log, "payload=" + zipPath + " size=" + new FileInfo(zipPath).Length);
            Report(form, "正在解压安装程序…", "Extracting setup…", 40);
            ExtractZip(form, zipPath, dir);
            try { File.Delete(zipPath); } catch { }
            Report(form, "正在校验安装程序…", "Verifying setup…", 86);
        }

        private static void ExtractZip(BootstrapForm form, string zipPath, string destDir)
        {
            using (FileStream fs = new FileStream(zipPath, FileMode.Open, FileAccess.Read))
            {
                long len = fs.Length;
                int tailLen = (int)Math.Min(66000L, len);
                byte[] tail = new byte[tailLen];
                fs.Seek(len - tailLen, SeekOrigin.Begin);
                ReadExactly(fs, tail, 0, tailLen);

                int eocd = -1;
                for (int i = tailLen - 22; i >= 0; i--)
                {
                    if (tail[i] == 0x50 && tail[i + 1] == 0x4b && tail[i + 2] == 0x05 && tail[i + 3] == 0x06)
                    {
                        eocd = i; break;
                    }
                }
                if (eocd < 0) throw new InvalidDataException("ZIP end-of-central-directory not found.");
                int count = BitConverter.ToUInt16(tail, eocd + 10);
                long cdOffset = BitConverter.ToUInt32(tail, eocd + 16);
                fs.Seek(cdOffset, SeekOrigin.Begin);

                for (int n = 0; n < count; n++)
                {
                    CommandCheck(form);
                    BinaryReader br = new BinaryReader(fs, Encoding.UTF8);
                    uint sig = br.ReadUInt32();
                    if (sig != 0x02014b50) throw new InvalidDataException("Bad ZIP central header.");
                    br.ReadUInt16(); br.ReadUInt16(); br.ReadUInt16();
                    ushort method = br.ReadUInt16();
                    br.ReadUInt16(); br.ReadUInt16(); br.ReadUInt32();
                    uint compSize = br.ReadUInt32();
                    uint uncompSize = br.ReadUInt32();
                    ushort nameLen = br.ReadUInt16();
                    ushort extraLen = br.ReadUInt16();
                    ushort commentLen = br.ReadUInt16();
                    br.ReadUInt16(); br.ReadUInt16(); br.ReadUInt32();
                    uint localOffset = br.ReadUInt32();
                    string name = Encoding.UTF8.GetString(br.ReadBytes(nameLen));
                    br.ReadBytes(extraLen); br.ReadBytes(commentLen);
                    long nextCentral = fs.Position;
                    if (name.EndsWith("/")) continue;
                    string safeName = Path.GetFileName(name);
                    if (string.IsNullOrEmpty(safeName)) continue;

                    long dataStart = LocalDataOffset(fs, localOffset);
                    if (dataStart < 0) throw new InvalidDataException("Bad ZIP local header.");
                    fs.Seek(dataStart, SeekOrigin.Begin);
                    byte[] compressed = new byte[compSize];
                    ReadExactly(fs, compressed, 0, compressed.Length);

                    string outPath = Path.Combine(destDir, safeName);
                    if (method == 0)
                    {
                        using (FileStream outFs = new FileStream(outPath, FileMode.Create, FileAccess.Write))
                            outFs.Write(compressed, 0, compressed.Length);
                    }
                    else if (method == 8)
                    {
                        using (MemoryStream ms = new MemoryStream(compressed))
                        using (DeflateStream ds = new DeflateStream(ms, CompressionMode.Decompress))
                        using (FileStream outFs = new FileStream(outPath, FileMode.Create, FileAccess.Write))
                        {
                            byte[] buffer = new byte[65536];
                            int read;
                            while ((read = ds.Read(buffer, 0, buffer.Length)) > 0)
                                outFs.Write(buffer, 0, read);
                        }
                    }
                    else throw new InvalidDataException("Unsupported ZIP method " + method);
                    if (uncompSize != 0 && new FileInfo(outPath).Length != uncompSize)
                        throw new InvalidDataException("Uncompressed size mismatch: " + safeName);
                    fs.Seek(nextCentral, SeekOrigin.Begin);
                    Report(form, "正在解压 " + safeName, "Extracting " + safeName,
                        50 + n * 10);
                }
            }
        }

        private static long LocalDataOffset(FileStream fs, long localOffset)
        {
            fs.Seek(localOffset, SeekOrigin.Begin);
            BinaryReader br = new BinaryReader(fs);
            if (br.ReadUInt32() != 0x04034b50) return -1;
            br.ReadUInt16(); br.ReadUInt16(); br.ReadUInt16(); br.ReadUInt16(); br.ReadUInt16();
            br.ReadUInt32(); br.ReadUInt32(); br.ReadUInt32();
            ushort nameLen = br.ReadUInt16();
            ushort extraLen = br.ReadUInt16();
            return fs.Position + nameLen + extraLen;
        }

        private static void VerifyFiles(BootstrapForm form, string dir, string log)
        {
            string[] names = new string[] { InnerName, "OpenStarCloud-0.1.7-inner-0.bin", "OpenStarCloud-0.1.7-inner-1.bin" };
            long[] sizes = new long[] { 1212928L, 26023L, 130923127L };
            string[] hashes = new string[] {
                "c3ffa8675f59dbba7d8be947132ac637907232cac55b25deeece3c3a724c4221",
                "1623b48088da7ddf3bcf6cbc1b20e3e190ccd47cb1087860bad2785c4b7c78eb",
                "7b4cfc91cd6e7af09edcdd368439352b1b564e8208189301077e9b0ed2a17fc2"
            };
            for (int i = 0; i < names.Length; i++)
            {
                CommandCheck(form);
                string p = Path.Combine(dir, names[i]);
                if (!File.Exists(p)) throw new FileNotFoundException("Missing " + names[i]);
                FileInfo fi = new FileInfo(p);
                if (fi.Length != sizes[i])
                    throw new InvalidDataException(names[i] + " size mismatch: " + fi.Length + " != " + sizes[i]);
                string sha = Sha256(p);
                Log(log, "verify=" + names[i] + " size=" + fi.Length + " sha=" + sha);
                if (!string.Equals(sha, hashes[i], StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException(names[i] + " SHA256 mismatch.");
                Report(form, "已校验 " + names[i], "Verified " + names[i], 90 + i * 3);
            }
        }

        private static string Sha256(string path)
        {
            using (FileStream fs = new FileStream(path, FileMode.Open, FileAccess.Read))
            using (SHA256Managed sha = new SHA256Managed())
            {
                byte[] hash = sha.ComputeHash(fs);
                StringBuilder sb = new StringBuilder(hash.Length * 2);
                for (int i = 0; i < hash.Length; i++) sb.Append(hash[i].ToString("x2"));
                return sb.ToString();
            }
        }

        private static void StartInner(string dir, bool zh)
        {
            string inner = Path.Combine(dir, InnerName);
            Environment.SetEnvironmentVariable("TEMP", dir);
            Environment.SetEnvironmentVariable("TMP", dir);
            Environment.CurrentDirectory = dir;

            ProcessStartInfo psi = new ProcessStartInfo();
            psi.FileName = inner;
            psi.Arguments = "/TEMP=\"" + dir + "\"";
            psi.WorkingDirectory = dir;
            psi.UseShellExecute = true;
            psi.Verb = "runas";
            try
            {
                Process p = Process.Start(psi);
                if (p == null) throw new InvalidOperationException("Process.Start returned null.");
                p.WaitForExit();
            }
            catch (Win32Exception ex)
            {
                if (ex.NativeErrorCode == 1223)
                    throw new CanceledException(zh ? "用户取消了 UAC 提权。" : "UAC elevation was canceled.");
                throw;
            }
        }

        private static void CommandCheck(BootstrapForm form)
        {
            if (form != null && form.CancelRequested) throw new CanceledException();
        }

        private static void Report(BootstrapForm form, string zh, string en, int percent)
        {
            if (form != null) form.SafeProgress(form.Zh ? zh : en, percent);
            else Console.WriteLine(en + " (" + percent + "%)");
        }

        private static void Fail(BootstrapForm form, string message)
        {
            if (form != null) form.SafeFail(message);
            else
            {
                Console.Error.WriteLine(message);
                try { MessageBox.Show(message, "OpenStarCloud", MessageBoxButtons.OK, MessageBoxIcon.Error); } catch { }
            }
        }

        private static bool IsChinese()
        {
            try { return CultureInfo.CurrentUICulture.Name.StartsWith("zh", StringComparison.OrdinalIgnoreCase); }
            catch { return false; }
        }

        private static bool HasArg(string[] args, string value)
        {
            for (int i = 0; i < args.Length; i++)
                if (string.Equals(args[i], value, StringComparison.OrdinalIgnoreCase)) return true;
            return false;
        }

        private static string GetArg(string[] args, string key)
        {
            for (int i = 0; i < args.Length; i++)
            {
                if (args[i].StartsWith(key + "=", StringComparison.OrdinalIgnoreCase))
                    return args[i].Substring(key.Length + 1);
            }
            return "";
        }

        private static void Log(string path, string message)
        {
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                File.AppendAllText(path, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " " + message + "\r\n", Encoding.UTF8);
            }
            catch { }
        }

        private static void ReadExactly(Stream s, byte[] buffer, int offset, int count)
        {
            int done = 0;
            while (done < count)
            {
                int read = s.Read(buffer, offset + done, count - done);
                if (read <= 0) throw new EndOfStreamException();
                done += read;
            }
        }

        private sealed class CanceledException : Exception
        {
            public CanceledException() { }
            public CanceledException(string message) : base(message) { }
        }
    }

    internal sealed class BootstrapForm : Form
    {
        private readonly bool _zh;
        private readonly Label _status;
        private readonly ProgressBar _bar;
        private readonly Button _cancel;
        private bool _cancelRequested;
        private bool _finished;
        private string _setupDir = "";

        public bool Zh { get { return _zh; } }
        public bool CancelRequested { get { return _cancelRequested; } }
        public string SetupDir { get { return _setupDir; } set { _setupDir = value; } }

        public BootstrapForm(bool zh)
        {
            _zh = zh;
            Text = "OpenStarCloud " + "0.1.7" + (zh ? " 安装" : " Setup");
            Width = 500;
            Height = 190;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            MinimizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(23, 31, 45);
            ForeColor = Color.FromArgb(232, 238, 248);
            Font = new Font("Microsoft YaHei", 9F, FontStyle.Regular);
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

            PictureBox logo = new PictureBox();
            logo.Left = 18; logo.Top = 18; logo.Width = 48; logo.Height = 48;
            logo.SizeMode = PictureBoxSizeMode.Zoom;
            try { if (Icon != null) logo.Image = Icon.ToBitmap(); } catch { }
            Controls.Add(logo);

            Label title = new Label();
            title.Left = 80; title.Top = 18; title.Width = 390; title.Height = 28;
            title.Font = new Font("Microsoft YaHei", 13F, FontStyle.Bold);
            title.Text = "OpenStarCloud " + (zh ? "桌面版 0.1.7" : "Desktop 0.1.7");
            Controls.Add(title);

            _status = new Label();
            _status.Left = 80; _status.Top = 52; _status.Width = 390; _status.Height = 22;
            _status.Text = zh ? "正在准备安装…" : "Preparing installation…";
            Controls.Add(_status);

            _bar = new ProgressBar();
            _bar.Left = 80; _bar.Top = 82; _bar.Width = 390; _bar.Height = 16;
            _bar.Minimum = 0; _bar.Maximum = 100;
            Controls.Add(_bar);

            _cancel = new Button();
            _cancel.Text = zh ? "取消" : "Cancel";
            _cancel.Left = 390; _cancel.Top = 116; _cancel.Width = 80; _cancel.Height = 28;
            _cancel.Click += delegate
            {
                _cancelRequested = true;
                _cancel.Enabled = false;
                SafeProgress(zh ? "正在取消…" : "Canceling…", _bar.Value);
            };
            Controls.Add(_cancel);

            FormClosing += delegate(object sender, FormClosingEventArgs e)
            {
                if (!_finished)
                {
                    _cancelRequested = true;
                    _cancel.Enabled = false;
                    e.Cancel = true;
                    SafeProgress(zh ? "正在取消…" : "Canceling…", _bar.Value);
                }
            };
        }

        public void SafeProgress(string text, int percent)
        {
            try
            {
                if (IsDisposed) return;
                if (InvokeRequired) BeginInvoke(new MethodInvoker(delegate { SafeProgress(text, percent); }));
                else
                {
                    _status.Text = text;
                    if (percent < _bar.Minimum) percent = _bar.Minimum;
                    if (percent > _bar.Maximum) percent = _bar.Maximum;
                    _bar.Value = percent;
                }
            }
            catch { }
        }

        public void SafeFail(string message)
        {
            try
            {
                if (IsDisposed) return;
                if (InvokeRequired) BeginInvoke(new MethodInvoker(delegate { SafeFail(message); }));
                else MessageBox.Show(this, message, Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
            catch { }
        }

        public void SafeFinish(int code)
        {
            try
            {
                if (IsDisposed) return;
                if (InvokeRequired) BeginInvoke(new MethodInvoker(delegate { SafeFinish(code); }));
                else
                {
                    _finished = true;
                    if (code == 0) _bar.Value = 100;
                    Close();
                }
            }
            catch { }
        }
    }
}
