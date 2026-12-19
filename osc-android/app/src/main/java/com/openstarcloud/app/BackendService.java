package com.openstarcloud.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Log;

import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.net.InetSocketAddress;
import java.net.Socket;

/**
 * 常驻前台服务：把 assets 里的前端解压到外部存储，然后 exec nativeLibraryDir
 * 下的 libopenlist.so（实际是 Go 静态编译的可执行文件）。
 */
public class BackendService extends Service {

    public static final String ACTION_START = "com.openstarcloud.app.action.START";
    public static final String ACTION_STOP = "com.openstarcloud.app.action.STOP";
    public static final String ACTION_CHECK = "com.openstarcloud.app.action.CHECK";

    public static final int PORT = 9178;

    public static final int STATE_STOPPED = 0;
    public static final int STATE_STARTING = 1;
    public static final int STATE_RUNNING = 2;
    public static final int STATE_ERROR = 3;

    private static final String TAG = "OpenStarCloud";
    private static final String CHANNEL_ID = "osc_backend";
    private static final int NOTIF_ID = 9178;
    private static final int MAX_LOG_CHARS = 24000;
    private static final int START_TIMEOUT_MS = 90000;
    private static final int FIRST_START_GRACE_MS = 60000;

    private static volatile int sState = STATE_STOPPED;
    private static volatile String sMessage = "未启动";
    private static volatile String sRootPath = "";
    private static volatile String sDataPath = "";
    private static volatile boolean sUserStopped = false;
    private static final StringBuilder sLog = new StringBuilder();

    private Process proc;
    private volatile boolean stopping;
    private volatile boolean foregroundStarted;
    private PowerManager.WakeLock wakeLock;
    private BufferedWriter fileWriter;
    private Thread startThread;
    private Thread pumpThread;
    private Thread monitorThread;
    private volatile int watchdogRestarts;

    // ---------------- 静态状态（Activity 轮询） ----------------

    public static int getState() {
        return sState;
    }

    public static String getMessage() {
        return sMessage;
    }

    public static String getRootPath() {
        return sRootPath;
    }

    public static String getDataPath() {
        return sDataPath;
    }

    /** 设置页切换存储位置后同步显示路径（进程内）。 */
    public static void setRootPath(String path) {
        sRootPath = path == null ? "" : path;
    }

    public static boolean isRunning() {
        return sState == STATE_RUNNING || sState == STATE_STARTING;
    }

    public static boolean isUserStopped() {
        return sUserStopped;
    }

    public static void setUserStopped(boolean v) {
        sUserStopped = v;
    }

    public static String getLog() {
        synchronized (sLog) {
            return sLog.toString();
        }
    }

    private static void bufferLog(String line) {
        synchronized (sLog) {
            sLog.append(line).append('\n');
            if (sLog.length() > MAX_LOG_CHARS) {
                sLog.delete(0, sLog.length() - MAX_LOG_CHARS);
            }
        }
    }

    // ---------------- 生命周期 ----------------

    @Override
    public void onCreate() {
        super.onCreate();
        createChannel();
        try {
            PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
            if (pm != null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "OpenStarCloud::backend");
                wakeLock.setReferenceCounted(false);
                wakeLock.acquire();
            }
        } catch (Throwable t) {
            Log.w(TAG, "wakelock failed", t);
        }
        AlarmScheduler.schedule(this);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? ACTION_START : intent.getAction();
        if (ACTION_STOP.equals(action)) {
            sUserStopped = true;
            log("[app] 用户停止服务");
            AlarmScheduler.cancel(this);
            stopBackend(true);
            stopForegroundCompat();
            stopSelf();
            return START_NOT_STICKY;
        }
        if (ACTION_CHECK.equals(action)) {
            startForegroundCompat(I18n.tr(this, "正在检查后台服务…"));
            if (sUserStopped) {
                return START_STICKY;
            }
            if (proc == null || !processAlive(proc)) {
                restartFromWatchdog("alarm");
            } else {
                updateNotification();
            }
            AlarmScheduler.schedule(this);
            return START_STICKY;
        }

        sUserStopped = false;
        // 必须在 5 秒内 startForeground
        startForegroundCompat("正在启动 OpenStarCloud…");

        if (proc == null && sState != STATE_STARTING) {
            sState = STATE_STARTING;
            sMessage = "正在启动…";
            startThread = new Thread(new Runnable() {
                @Override
                public void run() {
                    startBackend();
                }
            }, "osc-start");
            startThread.start();
        } else if (sState == STATE_RUNNING) {
            updateNotification();
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        log("[app] service onDestroy");
        stopBackend(false);
        if (wakeLock != null && wakeLock.isHeld()) {
            try {
                wakeLock.release();
            } catch (Throwable ignored) {
            }
        }
        closeWriter();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    // ---------------- 启动后端 ----------------

    private void startBackend() {
        try {
            // 用户目录：只放用户文件，存储 mount=/ 指向它
            File userRoot = Storage.resolveRoot(this);
            sRootPath = userRoot.getAbsolutePath();
            File filesRoot = getFilesDir();
            // 0.2.3：旧版本把 data/web/logs 放在用户目录，先搬到 App 私有目录再删除
            String migrated = InternalDirs.migrateLegacy(userRoot, filesRoot);
            if (migrated != null && migrated.length() > 0) {
                log("[app] 旧工作目录已迁移到私有空间: " + migrated);
            }
            File data = InternalDirs.data(filesRoot);
            File web = InternalDirs.web(filesRoot);
            File logs = InternalDirs.logs(filesRoot);
            sDataPath = data.getAbsolutePath();
            mkdirs(data);
            mkdirs(logs);
            openWriter(new File(logs, "openlist.log"));
            log("[app] 用户目录=" + userRoot.getAbsolutePath() + "（只放用户文件）");
            log("[app] 内部数据=" + data.getAbsolutePath());
            log("[app] Web 目录=" + web.getAbsolutePath());

            Assets.extractIfNeeded(this, web);
            log("[app] 前端资源就绪: " + new File(web, "index.html").length() + " bytes index.html");

            boolean firstRun = !new File(data, "data.db").exists();
            log("[app] 首次启动=" + firstRun);
            File cfg = Config.ensure(data, web, logs, PORT);
            log("[app] config=" + cfg.getAbsolutePath());

            // 清理旧版本遗留的 files/bin/openlist：Android 10+ 不允许在此执行
            try {
                File stale = new File(new File(getFilesDir(), "bin"), "openlist");
                if (stale.exists()) {
                    boolean ok = stale.delete();
                    log("[app] 清理旧 files/bin/openlist=" + ok);
                }
            } catch (Throwable ignored) {
            }

            // 清理旧版本可能残留的可执行副本（只删明确文件名）
            cleanupStaleExecutables();

            // 只允许从 nativeLibraryDir 执行；列出真实目录，便于确认解压结果
            File nativeDir = new File(getApplicationInfo().nativeLibraryDir);
            String[] nativeNames = nativeDir.list();
            StringBuilder names = new StringBuilder();
            if (nativeNames != null) {
                for (int i = 0; i < nativeNames.length && i < 10; i++) {
                    if (names.length() > 0) names.append(", ");
                    names.append(nativeNames[i]);
                }
            }
            log("[app] nativeLibraryDir=" + nativeDir.getAbsolutePath()
                    + " exists=" + nativeDir.exists() + " count="
                    + (nativeNames == null ? -1 : nativeNames.length) + " files=[" + names + "]");

            String binPath = nativeDir.getAbsolutePath() + "/libopenlist.so";
            File bin = new File(binPath);
            // 极少数 ROM 解压有延迟，最多等 2 秒
            for (int i = 0; i < 20 && !bin.exists(); i++) {
                try { Thread.sleep(100); } catch (InterruptedException ignored) {}
            }
            if (!bin.exists()) {
                if (!nativeDir.exists() || nativeNames == null || nativeNames.length == 0) {
                    throw new IOException("当前设备架构不支持：nativeLibraryDir 为空 " + binPath);
                }
                throw new IOException("未解压 native 库：目录中没有 libopenlist.so（"
                        + nativeDir.getAbsolutePath() + "）");
            }
            if (!bin.canExecute()) {
                throw new IOException("后端文件不可执行（nativeLibraryDir）: " + binPath);
            }
            log("[app] binary=" + binPath + " size=" + bin.length() + " canExecute=" + bin.canExecute());

            // 默认管理员账号（admin/123，可在管理后台改）；密码存 App 私有目录
            AdminStore.ensureDefaults(this);
            final String adminUser = AdminStore.getUsername(this);
            final String adminPassword = AdminStore.getPassword(this);
            final String passwordMirror = AdminStore.mirrorFile(this).getAbsolutePath();
            final String mutoolPath = Mutool.ensure(this);
            log("[app] mutool=" + (mutoolPath.length() == 0 ? "未内置" : mutoolPath));
            log("[app] 默认管理员=" + adminUser + "（密码已隐藏），改密后自动同步到本机展示");

            ProcessBuilder pb = new ProcessBuilder(
                    binPath,
                    "server",
                    "--data", data.getAbsolutePath(),
                    "--log-std");
            pb.directory(userRoot);
            pb.redirectErrorStream(true);
            try {
                pb.environment().put("HOME", getFilesDir().getAbsolutePath());
                pb.environment().put("TMPDIR", getCacheDir().getAbsolutePath());
                pb.environment().put("TZ", "Asia/Shanghai");
                pb.environment().put("GOMEMLIMIT", "128MiB");
                if (mutoolPath.length() > 0) {
                    pb.environment().put("OPENSTARC_MUTOOL", mutoolPath);
                }
                // 首次启动由后端自动创建 admin；密码从 App 私有配置来，不写日志
                pb.environment().put("OPENLIST_ADMIN_PASSWORD", adminPassword);
                // 后端在“创建管理员/修改管理员密码”时把明文镜像到该文件，供主界面展示
                pb.environment().put("OPENLIST_ADMIN_PASSWORD_FILE", passwordMirror);
            } catch (Throwable ignored) {
            }

            try { log("[app] abi=" + java.util.Arrays.toString(android.os.Build.SUPPORTED_ABIS)); } catch (Throwable ignored) {}
            log("[app] exec ...");
            try {
                proc = pb.start();
            } catch (IOException execError) {
                log("[app] nativeLibraryDir 执行失败: " + execError);
                throw new IOException("无法执行 nativeLibraryDir 后端: " + execError + " / " + execError.getMessage());
            }
            log("[app] 后端进程已启动");

            startPump(proc);
            startMonitor(proc);

            boolean ready = waitPort(PORT, START_TIMEOUT_MS + (firstRun ? FIRST_START_GRACE_MS : 0));
            if (!ready) {
                if (proc != null && processAlive(proc) && sState != STATE_ERROR) {
                    sState = STATE_ERROR;
                    String logPath = new File(logs, "openlist.log").getAbsolutePath();
                    sMessage = "后端启动超时（端口 " + PORT + " 未就绪）\n日志：" + logPath
                            + "\n" + tail(20);
                    log("[app] 端口等待超时，进程仍在；不再自动重启");
                    recordBackendError(this, sMessage);
                    try { proc.destroy(); } catch (Throwable ignored) {}
                } else if (proc == null || !processAlive(proc)) {
                    log("[app] 等待端口时进程已退出，交给 monitor/watchdog");
                }
                updateNotification();
                stopForegroundCompat();
                stopSelf();
                return;
            }

            sState = STATE_RUNNING;
            sMessage = "运行中";
            log("[app] 后端已就绪: http://127.0.0.1:" + PORT + "/");
            String token = LocalAuth.ensureToken(this);
            if (token != null) {
                log("[auth] 本机自动登录管理员成功");
                boolean guestOk = GuestPolicy.ensure(token);
                log(guestOk
                        ? "[guest] 游客只读校准通过: disabled=false permission=5376 allow_ldap=true"
                        : "[guest] 游客只读校准失败（已重试 3 次）");
                boolean storageOk = StorageBootstrap.ensure(this, token);
                log(storageOk
                        ? "[storage] 本机存储已就绪（Local, mount=/, root=" + sRootPath + "）"
                        : "[storage] 本机存储初始化失败，首页可能显示 storage not found");
            } else {
                log("[auth] 本机自动登录失败，将退回游客态");
            }
            updateNotification();
        } catch (Throwable t) {
            Log.e(TAG, "start failed", t);
            sState = STATE_ERROR;
            sMessage = "启动失败: " + t + "\n" + tail(40);
            log("[app] 启动失败: " + Log.getStackTraceString(t));
            updateNotification();
            stopForegroundCompat();
            stopSelf();
        }
    }

    private void cleanupStaleExecutables() {
        String[] paths = new String[]{
                new File(new File(getFilesDir(), "bin"), "openlist").getAbsolutePath(),
                new File(getCacheDir(), "openlist").getAbsolutePath(),
                new File(getCodeCacheDir(), "openlist").getAbsolutePath(),
                new File(new File(getCacheDir(), "bin"), "openlist").getAbsolutePath(),
                new File(new File(getCodeCacheDir(), "bin"), "openlist").getAbsolutePath()
        };
        for (String p : paths) {
            try {
                File f = new File(p);
                if (f.exists()) {
                    boolean ok = f.delete();
                    log("[app] 清理旧可执行副本=" + p + " ok=" + ok);
                }
            } catch (Throwable ignored) {
            }
        }
    }

    private static void recordBackendError(android.content.Context ctx, String msg) {
        try {
            ctx.getSharedPreferences("osc_settings", MODE_PRIVATE).edit()
                    .putString("last_backend_error", msg == null ? "" : msg).apply();
        } catch (Throwable ignored) {
        }
    }

    private static boolean processAlive(Process p) {
        if (p == null) return false;
        try {
            p.exitValue();
            return false;
        } catch (IllegalThreadStateException running) {
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    private void startPump(final Process p) {
        pumpThread = new Thread(new Runnable() {
            @Override
            public void run() {
                BufferedReader reader = null;
                try {
                    reader = new BufferedReader(new InputStreamReader(p.getInputStream(), "UTF-8"));
                    String line;
                    while ((line = reader.readLine()) != null) {
                        // 后端创建管理员时会把初始密码打到 stdout，这里必须过滤掉
                        if (line.contains("initial password is:")) {
                            log("  [backend] 管理员账号已创建（初始密码已隐藏）");
                            continue;
                        }
                        log("  " + line);
                    }
                } catch (Throwable t) {
                    log("[app] 读取后端输出结束: " + t.getMessage());
                } finally {
                    closeQuietly(reader);
                }
            }
        }, "osc-log");
        pumpThread.start();
    }

    private void restartFromWatchdog(final String reason) {
        if (proc != null && processAlive(proc)) {
            log("[watchdog] 跳过重启：进程仍存活（" + reason + "），继续等待端口");
            return;
        }
        if (watchdogRestarts >= 3) {
            sState = STATE_ERROR;
            sMessage = "后端连续异常退出，自动重启已达 3 次\n" + tail(40);
            updateNotification();
            return;
        }
        watchdogRestarts++;
        log("[watchdog] " + reason + "，自动重启 " + watchdogRestarts + "/3");
        sState = STATE_STARTING;
        sMessage = "后端异常退出，正在自动重启（" + watchdogRestarts + "/3）…";
        updateNotification();
        startThread = new Thread(new Runnable() {
            @Override
            public void run() {
                startBackend();
            }
        }, "osc-watchdog");
        startThread.start();
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        log("[app] 任务被移除，前台服务保持运行");
        AlarmScheduler.schedule(this);
        if (RomHelper.isVendor()) {
            updateNotification(I18n.tr(this, "后台服务运行中") + " · " + urlText()
                    + "\n" + I18n.tr(this, "若被系统清理，请开启自启动/后台运行") + " · " + I18n.tr(this, "点按恢复"));
        } else {
            updateNotification();
        }
        super.onTaskRemoved(rootIntent);
    }

    private String urlText() {
        String ip = NetUtils.getLanIp();
        return ip == null ? "等待网络" : "http://" + ip + ":" + PORT;
    }

    private void startMonitor(final Process p) {
        monitorThread = new Thread(new Runnable() {
            @Override
            public void run() {
                int code = -1;
                try {
                    code = p.waitFor();
                } catch (Throwable ignored) {
                }
                log("[app] 后端进程退出 code=" + code);
                if (stopping) {
                    return;
                }
                proc = null;
                if (watchdogRestarts < 3) {
                    restartFromWatchdog("process exit code=" + code);
                    return;
                }
                if (sState != STATE_ERROR) {
                    sState = STATE_ERROR;
                    sMessage = "后端进程异常退出（code=" + code + "），自动重启失败\n" + tail(40);
                }
                updateNotification();
                stopForegroundCompat();
                stopSelf();
            }
        }, "osc-monitor");
        monitorThread.start();
    }

    private boolean waitPort(int port, long timeoutMs) {
        long start = System.currentTimeMillis();
        long end = start + timeoutMs;
        long nextNotice = start;
        while (System.currentTimeMillis() < end) {
            if (stopping) {
                return false;
            }
            if (proc == null || !processAlive(proc)) {
                return false;
            }
            Socket socket = new Socket();
            try {
                socket.connect(new InetSocketAddress("127.0.0.1", port), 600);
                return true;
            } catch (IOException e) {
                // not ready yet
            } finally {
                try { socket.close(); } catch (IOException ignored) {}
            }
            long now = System.currentTimeMillis();
            if (now >= nextNotice) {
                long sec = Math.max(0, (now - start) / 1000);
                sState = STATE_STARTING;
                sMessage = "正在启动（已等 " + sec + " 秒）…";
                updateNotification();
                log("[app] 等待端口 " + port + " " + sec + "s");
                nextNotice = now + 2000;
            }
            try {
                Thread.sleep(500);
            } catch (InterruptedException e) {
                return false;
            }
        }
        return false;
    }

    private void stopBackend(boolean userInitiated) {
        stopping = true;
        Process p = proc;
        proc = null;
        if (p != null) {
            log("[app] 正在停止后端…");
            try {
                p.destroy();
            } catch (Throwable ignored) {
            }
            try {
                Thread.sleep(900);
            } catch (InterruptedException ignored) {
            }
            try {
                int code = p.exitValue();
                log("[app] 后端已退出 code=" + code);
            } catch (IllegalThreadStateException e) {
                log("[app] SIGTERM 后进程仍在运行（将由系统回收）");
            } catch (Throwable ignored) {
            }
        }
        // 错误状态下 stopSelf 会触发 onDestroy，这里不要用“已停止”覆盖错误信息；
        // 用户主动点停止时才重置状态。
        if (userInitiated || sState != STATE_ERROR) {
            sState = STATE_STOPPED;
            sMessage = "已停止";
        }
        LocalAuth.invalidate();
    }

    // ---------------- 通知 ----------------

    private void createChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) {
                NotificationChannel ch = new NotificationChannel(
                        CHANNEL_ID, "OpenStarCloud 服务", NotificationManager.IMPORTANCE_LOW);
                ch.setDescription("保持 OpenStarCloud 文件服务在后台运行");
                ch.setShowBadge(false);
                nm.createNotificationChannel(ch);
            }
        }
    }

    private PendingIntent flagsIntent(Intent intent, int requestCode) {
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getActivity(this, requestCode, intent, flags);
    }

    private Notification buildNotification(String text) {
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            b = new Notification.Builder(this, CHANNEL_ID);
        } else {
            b = new Notification.Builder(this);
        }
        b.setSmallIcon(R.drawable.ic_stat);
        b.setContentTitle("OpenStarCloud");
        b.setContentText(text);
        b.setOngoing(true);
        b.setOnlyAlertOnce(true);
        b.setShowWhen(false);
        if (Build.VERSION.SDK_INT >= 16) {
            b.setPriority(Notification.PRIORITY_LOW);
        }
        if (Build.VERSION.SDK_INT >= 21) {
            b.setCategory(Notification.CATEGORY_SERVICE);
        }
        b.setContentIntent(flagsIntent(new Intent(this, MainActivity.class), 0));

        Intent stop = new Intent(this, BackendService.class).setAction(ACTION_STOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent stopPi = PendingIntent.getService(this, 1, stop, flags);
        b.addAction(android.R.drawable.ic_menu_close_clear_cancel, "停止", stopPi);
        return b.build();
    }

    private void startForegroundCompat(String text) {
        Notification n = buildNotification(text);
        if (Build.VERSION.SDK_INT >= 29) {
            int type = 0;
            if (Build.VERSION.SDK_INT >= 34) {
                type = ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE;
            }
            startForeground(NOTIF_ID, n, type);
        } else {
            startForeground(NOTIF_ID, n);
        }
        foregroundStarted = true;
    }

    private void stopForegroundCompat() {
        if (!foregroundStarted) {
            return;
        }
        foregroundStarted = false;
        try {
            if (Build.VERSION.SDK_INT >= 24) {
                stopForeground(Service.STOP_FOREGROUND_REMOVE);
            } else {
                stopForeground(true);
            }
        } catch (Throwable ignored) {
        }
    }

    private void updateNotification() {
        updateNotification(null);
    }

    private void updateNotification(String overrideText) {
        try {
            String text;
            if (sState == STATE_RUNNING) {
                String ip = NetUtils.getLanIp();
                text = ip == null
                        ? I18n.tr(this, "运行中 · 等待网络连接 · 点按恢复")
                        : I18n.tr(this, "运行中") + " · http://" + ip + ":" + PORT + " · " + I18n.tr(this, "点按恢复");
            } else if (sState == STATE_ERROR) {
                String msg = sMessage == null ? "启动失败" : sMessage;
                int nl = msg.indexOf('\n');
                text = nl > 0 ? msg.substring(0, nl) : msg;
            } else if (sState == STATE_STARTING) {
                text = I18n.tr(this, "正在启动…");
            } else {
                text = I18n.tr(this, "已停止");
            }
                        if (overrideText != null && overrideText.length() > 0) {
                text = overrideText;
            }
NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.notify(NOTIF_ID, buildNotification(text));
            }
        } catch (Throwable t) {
            Log.w(TAG, "notify failed", t);
        }
    }

    // ---------------- 日志 ----------------

    private void log(String line) {
        bufferLog(line);
        BufferedWriter w = fileWriter;
        if (w != null) {
            try {
                w.write(line);
                w.write('\n');
                w.flush();
            } catch (Throwable ignored) {
            }
        }
    }

    private String tail(int lines) {
        String all = getLog();
        String[] parts = all.split("\n");
        int start = Math.max(0, parts.length - lines);
        StringBuilder sb = new StringBuilder();
        for (int i = start; i < parts.length; i++) {
            sb.append(parts[i]).append('\n');
        }
        return sb.toString();
    }

    private void openWriter(File f) {
        try {
            fileWriter = new BufferedWriter(new OutputStreamWriter(new FileOutputStream(f, true), "UTF-8"));
            fileWriter.write("\n===== " + new java.util.Date().toString() + " =====\n");
            fileWriter.flush();
        } catch (Throwable t) {
            fileWriter = null;
        }
    }

    private void closeWriter() {
        BufferedWriter w = fileWriter;
        fileWriter = null;
        closeQuietly(w);
    }

    private static void mkdirs(File dir) throws IOException {
        if (!dir.exists() && !dir.mkdirs()) {
            throw new IOException("无法创建目录: " + dir);
        }
    }

    private static void closeQuietly(java.io.Closeable c) {
        if (c != null) {
            try {
                c.close();
            } catch (Throwable ignored) {
            }
        }
    }

    private static void copyFile(File src, File dst) throws IOException {
        java.io.FileInputStream in = new java.io.FileInputStream(src);
        FileOutputStream out = new FileOutputStream(dst);
        try {
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) {
                out.write(buf, 0, n);
            }
        } finally {
            closeQuietly(in);
            closeQuietly(out);
        }
    }
}
