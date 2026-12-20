package com.openstarcloud.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlarmManager;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.ProgressDialog;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.ContentResolver;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.lang.ref.WeakReference;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/**
 * 检查更新：请求更新服务 /api/latest，比对 versionCode。
 *
 * 触发时机：
 *   1. App 启动时（{@link #autoCheckOnLaunch}，24 小时内只自动提示一次）
 *   2. AlarmManager 每 24 小时（{@link #scheduleDailyCheck}，后台发现新版发通知）
 *   3. 设置页手动点击（{@link #checkManual}）
 *
 * 下载安装：DownloadManager 下载 → 校验 sha256 → FileProvider 拉起系统安装器；
 * Android 8+ 未授权"安装未知应用"时先引导用户去开启。
 */
public final class UpdateChecker {

    /** 更新服务地址：优先 HTTPS，失败自动降级 HTTP。 */
    public static final String API_URL_HTTPS = "https://oscupdate.jitaimei.top/api/latest";
    public static final String API_URL_HTTP = "http://oscupdate.jitaimei.top/api/latest";
    /** 兼容旧引用；实际 fetch() 会先 HTTPS 再 HTTP。 */
    public static final String API_URL = API_URL_HTTPS;

    /** 网盘侧静态版本清单兜底（core3 不可用时）。结构同 /api/latest，sign 固定。 */
    public static final String API_URL_STAR = "https://star.jitaimei.top/p/%E6%8A%95%E7%A8%BF%E5%88%B0%E6%98%9F%E8%BE%B0%E7%BD%91%E7%9B%984.0/OpenStarCloud%E6%B5%8B%E8%AF%95/latest/latest.json?sign=REDACTED";

    private static volatile String lastProtocol = "未检查";

    /** 最近一次检查实际使用的协议，供设置页显示。 */
    public static String getLastProtocol() {
        return lastProtocol;
    }

    /** 自动检查间隔：24 小时。 */
    public static final long INTERVAL_MS = 24L * 60L * 60L * 1000L;

    private static final String PREF = "osc_update";
    private static final String K_LAST_CHECK = "last_check_at";
    private static final String K_LAST_PROMPT = "last_prompt_at";
    private static final String K_PENDING_SHA = "pending_sha256";
    private static final String K_PENDING_SIZE = "pending_size";
    private static final String K_PENDING_FILE = "pending_file";
    private static final String K_PENDING_VERSION = "pending_version";
    private static final String K_DL_ID = "download_id";
    private static final String K_WAIT_DOWNLOAD = "wait_download";
    private static final String K_WAIT_VERSION = "wait_version";
    private static final String K_WAIT_URL = "wait_url";
    private static final String K_WAIT_SHA = "wait_sha";
    private static final String K_WAIT_SIZE = "wait_size";

    private static final String CHANNEL_ID = "osc_update";
    private static final int NOTIFY_ID = 4301;

    private static final Handler UI = new Handler(Looper.getMainLooper());
    private static WeakReference<Activity> hostActivity = new WeakReference<Activity>(null);
    private static BroadcastReceiver dlReceiver;
    private static long lastInstallPromptAt = 0L;
    private static ProgressDialog progressDialog;
    private static Runnable progressTick;
    private static long progressDownloadId = -1L;
    private static long lastPermissionPromptAt = 0L;

    private UpdateChecker() {
    }

    // ---------------- 数据 ----------------

    /** /api/latest 的 data 段。 */
    public static final class Info {
        public String version = "";
        public int versionCode = 0;
        public String fileName = "";
        public long size = 0L;
        public String sha256 = "";
        public String downloadUrl = "";
        public String downloadUrlX86 = "";
        public long sizeX86 = 0L;
        public String sha256X86 = "";
        public java.util.List<String> abis = new java.util.ArrayList<String>();
        public java.util.List<String> abisX86 = new java.util.ArrayList<String>();
        public String selectedGroup = "arm";
        public String protocol = "";
        public String minVersionCode = "";
        public List<String> notes = new ArrayList<String>();
        public List<String> notesZh = new ArrayList<String>();
        public List<String> notesEn = new ArrayList<String>();

        void selectAbiForDevice() throws IOException {
            String[] supported = Build.SUPPORTED_ABIS;
            boolean armDevice = false;
            boolean x86Device = false;
            if (supported != null) {
                for (String a : supported) {
                    if (a == null) continue;
                    if (a.startsWith("arm64") || a.startsWith("armeabi")) armDevice = true;
                    if (a.equals("x86") || a.equals("x86_64")) x86Device = true;
                }
            }

            boolean armUrlOk = downloadUrl != null && downloadUrl.length() > 0;
            boolean x86UrlOk = downloadUrlX86 != null && downloadUrlX86.length() > 0;
            boolean armShaOk = sha256 != null && sha256.length() == 64;
            boolean x86ShaOk = sha256X86 != null && sha256X86.length() == 64;

            // 0.4.26 的 x86 版曾把带 ARM 翻译的 x86 设备误判成 ARM（旧代码先判 arm 后判 x86）。
            // 现在只要设备声明了 x86/x86_64 且 x86 包 ABI 匹配，就优先选 x86 包；
            // 只有纯 ARM 设备，或清单没有可用 x86 包时才走 ARM。
            boolean x86Match = x86Device && matches(abisX86, supported);
            boolean armMatch = armDevice && matches(abis, supported);

            if (x86Match && x86UrlOk) {
                if (!x86ShaOk) {
                    throw new IOException("更新清单不完整（x86 包缺少 sha256）");
                }
                selectedGroup = "x86";
                downloadUrl = downloadUrlX86;
                size = sizeX86;
                sha256 = sha256X86;
            } else if (armMatch && armUrlOk) {
                if (!armShaOk) {
                    throw new IOException("更新清单不完整（ARM 包缺少 sha256）");
                }
                selectedGroup = "arm";
            } else {
                throw new IOException("当前架构暂无安装包（本机 ABI="
                        + java.util.Arrays.toString(supported) + "）");
            }
            if (downloadUrl == null || downloadUrl.length() == 0) {
                throw new IOException("更新清单缺少下载地址");
            }
        }

        private boolean matches(java.util.List<String> declared, String[] supported) {
            if (declared == null || declared.isEmpty()) {
                return true;
            }
            for (String d : declared) {
                for (String s : supported) {
                    if (d.equalsIgnoreCase(s)) return true;
                }
            }
            return false;
        }

        public List<String> notesFor(android.content.Context ctx) {
            List<String> list;
            if (com.openstarcloud.app.LanguagePrefs.isEnglish(ctx)) {
                list = (notesEn != null && !notesEn.isEmpty()) ? notesEn : notes;
            } else {
                list = notes;
            }
            return list == null ? new ArrayList<String>() : list;
        }

        public boolean isNewerThanInstalled() {
            return versionCode > BuildConfig.VERSION_CODE;
        }
    }

    /** 动画检查窗口结果回调：error 非空表示失败；在主线程调用。 */
    public interface CheckListener {
        void onCheckFinished(Info info, String error);
    }

    /** 手动检查（动画窗口用）：完成/失败后回调主线程，不弹旧 AlertDialog。 */
    public static void checkManualForDialog(final Activity act, final CheckListener listener) {
        if (act == null) {
            return;
        }
        hostActivity = new WeakReference<Activity>(act);
        new Thread(new Runnable() {
            @Override
            public void run() {
                final Info info;
                try {
                    info = fetch();
                } catch (final Exception e) {
                    final String msg = friendlyError(e);
                    saveUpdateError(act, msg);
                    UI.post(new Runnable() {
                        @Override
                        public void run() {
                            if (listener != null) {
                                listener.onCheckFinished(null, msg);
                            }
                        }
                    });
                    return;
                }
                prefs(act).edit().putLong(K_LAST_CHECK, System.currentTimeMillis()).apply();
                if (info.isNewerThanInstalled()) {
                    markPrompt(act);
                }
                UI.post(new Runnable() {
                    @Override
                    public void run() {
                        if (listener != null) {
                            listener.onCheckFinished(info, null);
                        }
                    }
                });
            }
        }, "osc-update-check").start();
    }

    // ---------------- 网络 ----------------

    /** 同步请求 /api/latest：HTTPS 失败（超时/连接/证书/HTTP）立即降级 HTTP。 */
    /** API 只返回中文 notes 时，从 Star 清单补 notesEn（英文环境用）。 */
    private static Info withStarNotes(Info primary) {
        if (primary == null || (primary.notesEn != null && !primary.notesEn.isEmpty())) {
            return primary;
        }
        try {
            Info star = fetchFrom(API_URL_STAR, "star");
            if (star != null && star.notesEn != null && !star.notesEn.isEmpty()) {
                primary.notesEn = star.notesEn;
            }
            if ((primary.notes == null || primary.notes.isEmpty())
                    && star != null && star.notes != null) {
                primary.notes = star.notes;
            }
        } catch (Exception ignored) {
        }
        return primary;
    }

    public static Info fetch() throws Exception {
        Exception last = null;
        try {
            Info info = fetchFrom(API_URL_HTTPS, "https");
            lastProtocol = "HTTPS";
            if (info.versionCode > BuildConfig.VERSION_CODE) {
                return withStarNotes(info);
            }
            // core3 可能仍返回旧版本；用 star 静态清单兜底
            return starIfStale(info);
        } catch (Exception e) {
            last = e;
        }
        try {
            Info info = fetchFrom(API_URL_HTTP, "http");
            info.downloadUrl = downgradeDownloadUrl(info.downloadUrl);
            lastProtocol = "HTTP（HTTPS 失败后降级）";
            if (info.versionCode > BuildConfig.VERSION_CODE) {
                return withStarNotes(info);
            }
            return starIfStale(info);
        } catch (Exception e) {
            last = e;
        }
        try {
            Info info = fetchFrom(API_URL_STAR, "star");
            // star 的 https 是正常的，不做 https→http 降级
            lastProtocol = "Star 静态清单";
            return withStarNotes(info);
        } catch (Exception e) {
            last = e;
        }
        lastProtocol = "不可用（https/http/star 均失败）";
        throw last != null ? last : new IOException("更新服务不可用");
    }

    /** 只有非 star 的 https 下载地址才降级为 http（star 的 https 正常）。 */
    private static String downgradeDownloadUrl(String url) {
        if (url != null && url.startsWith("https://")
                && !url.contains("star.jitaimei.top")) {
            return "http://" + url.substring("https://".length());
        }
        return url;
    }

    /** 主源版本不高于当前时，再读 star 静态清单；避免 core3 停在旧版导致永不提示更新。 */
    private static Info starIfStale(Info primary) {
        if (primary != null && primary.versionCode > BuildConfig.VERSION_CODE) {
            return primary;
        }
        try {
            Info star = fetchFrom(API_URL_STAR, "star");
            if (star != null && (primary == null || star.versionCode > primary.versionCode)) {
                lastProtocol = "Star 静态清单";
                return star;
            }
        } catch (Exception ignored) {
        }
        return withStarNotes(primary);
    }

    private static void saveUpdateError(Context ctx, String msg) {
        try {
            ctx.getSharedPreferences("osc_settings", Context.MODE_PRIVATE).edit()
                    .putString("last_update_error", msg == null ? "" : msg).apply();
        } catch (Throwable ignored) {
        }
    }

    private static String friendlyError(Exception e) {
        if (e == null) return "更新请求失败，请稍后重试。";
        String msg = e.getMessage() == null ? "" : e.getMessage();
        if (e instanceof java.net.SocketTimeoutException || msg.toLowerCase().contains("timeout")) {
            return "更新请求超时，请检查网络后重试。";
        }
        if (e instanceof java.net.UnknownHostException) {
            return "无法连接更新服务：当前网络不可用或域名无法解析。";
        }
        if (msg.contains("HTTP 5")) {
            return "更新服务暂时不可用（服务端 5xx），请稍后重试。";
        }
        if (e instanceof javax.net.ssl.SSLException || msg.contains("SSL")
                || msg.contains("CertPath") || msg.contains("Trust anchor")) {
            return "更新服务安全连接失败（TLS），请切换网络后重试。";
        }
        return "无法连接更新服务：" + msg + "\n\n请检查网络后重试。";
    }

    private static Info fetchFrom(String baseUrl, String protocol) throws Exception {
        HttpURLConnection conn = null;
        try {
            conn = UpdateSsl.open(baseUrl, 8000, 15000);
            conn.setRequestMethod("GET");
            conn.setRequestProperty("Accept", "application/json");
            conn.setRequestProperty("User-Agent", "OpenStarCloud-Android/" + BuildConfig.VERSION_NAME);
            conn.setInstanceFollowRedirects(true);
            int code = conn.getResponseCode();
            if (code != 200) {
                throw new IOException("更新服务返回 HTTP " + code);
            }
            String body = readAll(conn.getInputStream());
            JSONObject root = new JSONObject(body);
            JSONObject d = root.optJSONObject("data");
            if (d == null) {
                throw new IOException("更新服务返回格式异常（缺少 data）");
            }
            Info info = new Info();
            info.version = d.optString("version", "");
            info.versionCode = d.optInt("versionCode", 0);
            info.fileName = d.optString("fileName", "");
            info.size = d.optLong("size", 0L);
            info.sha256 = d.optString("sha256", "").toLowerCase();
            info.downloadUrl = d.optString("downloadUrl", "");
            info.downloadUrlX86 = d.optString("downloadUrlX86", "");
            info.sizeX86 = d.optLong("sizeX86", 0L);
            info.sha256X86 = d.optString("sha256X86", "").toLowerCase();
            JSONArray abiArr = d.optJSONArray("abi");
            if (abiArr != null) {
                for (int i = 0; i < abiArr.length(); i++) {
                    String a = abiArr.optString(i, "");
                    if (a.length() > 0) info.abis.add(a);
                }
            }
            JSONArray abiX86Arr = d.optJSONArray("abiX86");
            if (abiX86Arr != null) {
                for (int i = 0; i < abiX86Arr.length(); i++) {
                    String a = abiX86Arr.optString(i, "");
                    if (a.length() > 0) info.abisX86.add(a);
                }
            }
            info.minVersionCode = d.optString("minVersionCode", "");
            info.protocol = protocol;
            JSONArray arr = d.optJSONArray("notes");
            if (arr != null) {
                for (int i = 0; i < arr.length(); i++) {
                    Object raw = arr.opt(i);
                    if (raw instanceof JSONObject) {
                        // 历史对象格式：旧客户端会原样 stringify，新客户端取 .zh；英文取 .en
                        JSONObject o = (JSONObject) raw;
                        String zh = o.optString("zh", o.optString("en", ""));
                        String en = o.optString("en", zh);
                        if (zh.length() > 0) {
                            info.notesZh.add(zh);
                            info.notes.add(zh);
                        }
                        if (en.length() > 0) {
                            info.notesEn.add(en);
                        }
                    } else {
                        String s = arr.optString(i, "");
                        if (s.length() > 0) {
                            info.notesZh.add(s);
                            info.notes.add(s);
                        }
                    }
                }
            }
            JSONArray arrEn = d.optJSONArray("notesEn");
            if (arrEn != null) {
                for (int i = 0; i < arrEn.length(); i++) {
                    Object raw = arrEn.opt(i);
                    if (raw instanceof JSONObject) {
                        JSONObject o = (JSONObject) raw;
                        String en = o.optString("en", o.optString("zh", ""));
                        if (en.length() > 0) info.notesEn.add(en);
                    } else {
                        String s = arrEn.optString(i, "");
                        if (s.length() > 0) info.notesEn.add(s);
                    }
                }
            }
            info.selectAbiForDevice();
            if (info.version.length() == 0 || info.versionCode <= 0) {
                throw new IOException("更新服务返回的版本信息不完整");
            }
            if (info.downloadUrl.length() == 0) {
                info.downloadUrl = baseUrl.replace("/api/latest", "/api/download");
            }
            return info;
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    private static String readAll(InputStream in) throws IOException {
        try {
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) {
                bos.write(buf, 0, n);
            }
            return new String(bos.toByteArray(), "UTF-8");
        } finally {
            try {
                in.close();
            } catch (IOException ignored) {
            }
        }
    }

    // ---------------- 触发入口 ----------------

    /** App 启动时调用：距上次检查超过 24 小时才真正发请求。 */
    public static void autoCheckOnLaunch(final Activity act) {
        if (act == null) {
            return;
        }
        hostActivity = new WeakReference<Activity>(act);
        SharedPreferences sp = prefs(act);
        long now = System.currentTimeMillis();
        if (now - sp.getLong(K_LAST_CHECK, 0L) < INTERVAL_MS) {
            return;
        }
        UI.postDelayed(new Runnable() {
            @Override
            public void run() {
                checkAsync(act, false, null);
            }
        }, 1200);
    }

    /** 设置页"检查更新"按钮：无论结果都给出明确反馈。 */
    public static void checkManual(final Activity act) {
        checkManual(act, null);
    }

    /** onDone 在检查完成（成功或失败）后回主线程执行，供设置页刷新协议显示。 */
    public static void checkManual(final Activity act, final Runnable onDone) {
        if (act == null) {
            return;
        }
        hostActivity = new WeakReference<Activity>(act);
        if (!UpdateCheckDialog.show(act, onDone)) {
            I18n.makeToast(act, I18n.tr(act, "正在检查更新…"), Toast.LENGTH_SHORT).show();
            checkAsync(act, true, onDone);
        }
    }

    private static void checkAsync(final Activity act, final boolean manual, final Runnable onDone) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                final Info info;
                try {
                    info = fetch();
                } catch (final Exception e) {
                    UI.post(new Runnable() {
                        @Override
                        public void run() {
                            saveUpdateError(act, friendlyError(e));
                            if (isAlive(act) && manual) {
                                new AlertDialog.Builder(act)
                                        .setTitle(I18n.tr(act, "检查更新失败"))
                                        .setMessage(friendlyError(e))
                                        .setPositiveButton(I18n.tr(act, "知道了"), null)
                                        .show();
                            }
                            if (onDone != null) {
                                onDone.run();
                            }
                        }
                    });
                    return;
                }

                prefs(act).edit().putLong(K_LAST_CHECK, System.currentTimeMillis()).apply();

                UI.post(new Runnable() {
                    @Override
                    public void run() {
                        if (!isAlive(act)) {
                            if (onDone != null) {
                                onDone.run();
                            }
                            return;
                        }
                        if (info.isNewerThanInstalled()) {
                            if (manual || shouldAutoPrompt(act)) {
                                markPrompt(act);
                                showUpdateDialog(act, info);
                            }
                        } else if (manual) {
                            new AlertDialog.Builder(act)
                                    .setTitle(I18n.tr(act, "已是最新版本"))
                                    .setMessage("当前版本 " + BuildConfig.VERSION_NAME
                                            + "（versionCode " + BuildConfig.VERSION_CODE + "）\n"
                                            + "线上最新 " + info.version
                                            + "（versionCode " + info.versionCode + "）\n"
                                            + "本次协议：" + getLastProtocol())
                                    .setPositiveButton("知道了", null)
                                    .show();
                        }
                        if (onDone != null) {
                            onDone.run();
                        }
                    }
                });
            }
        }, "osc-update-check").start();
    }

    private static boolean shouldAutoPrompt(Context ctx) {
        return System.currentTimeMillis() - prefs(ctx).getLong(K_LAST_PROMPT, 0L) >= INTERVAL_MS;
    }

    private static void markPrompt(Context ctx) {
        prefs(ctx).edit().putLong(K_LAST_PROMPT, System.currentTimeMillis()).apply();
    }

    private static boolean isAlive(Activity act) {
        return act != null && !act.isFinishing()
                && (Build.VERSION.SDK_INT < 17 || !act.isDestroyed());
    }

    // ---------------- 弹窗 ----------------

    private static void showUpdateDialog(final Activity act, final Info info) {
        StringBuilder sb = new StringBuilder();
        sb.append(I18n.tr(act, "当前版本 ")).append(BuildConfig.VERSION_NAME)
                .append("（").append(BuildConfig.VERSION_CODE).append("）\n");
        sb.append(I18n.tr(act, "最新版本 ")).append(info.version)
                .append("（").append(info.versionCode).append("）\n");
        sb.append(I18n.tr(act, "安装包 ")).append(humanSize(info.size)).append("\n");
        java.util.List<String> noteList = info.notesFor(act);
        if (!noteList.isEmpty()) {
            sb.append(I18n.tr(act, "\n更新内容：\n"));
            for (String n : noteList) {
                if (n != null && n.length() > 0) {
                    sb.append("· ").append(n).append("\n");
                }
            }
        }
        new AlertDialog.Builder(act)
                .setTitle(I18n.tr(act, "发现新版本") + " " + info.version)
                .setMessage(sb.toString().trim())
                .setNegativeButton(I18n.tr(act, "稍后"), null)
                .setPositiveButton(I18n.tr(act, "立即更新"), new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        startDownload(act, info);
                    }
                })
                .show();
    }

    // ---------------- 下载 / 安装 ----------------

    /** MainActivity/SettingsActivity.onResume 调用：授权返回后自动继续下载或安装。 */
    public static void onResume(Activity act) {
        if (act == null) {
            return;
        }
        hostActivity = new WeakReference<Activity>(act);
        SharedPreferences sp = prefs(act);
        if (sp.getBoolean(K_WAIT_DOWNLOAD, false)) {
            if (canInstall(act)) {
                Info info = loadWaitingInfo(sp);
                sp.edit().putBoolean(K_WAIT_DOWNLOAD, false).apply();
                if (info != null) {
                    downloadNow(act, info);
                }
            } else if (System.currentTimeMillis() - lastPermissionPromptAt > 1500L) {
                showInstallPermissionDialog(act, true);
            }
            return;
        }
        String path = sp.getString(K_PENDING_FILE, "");
        if (path.length() > 0) {
            final File f = new File(path);
            if (!f.exists()) {
                sp.edit().putString(K_PENDING_FILE, "").apply();
                return;
            }
            if (canInstall(act)) {
                verifyPendingInstall(act, f, sp.getString(K_PENDING_SHA, ""));
            } else if (System.currentTimeMillis() - lastPermissionPromptAt > 1500L) {
                showInstallPermissionDialog(act, false);
            }
        }
    }

    private static volatile boolean pendingVerifyRunning = false;

    /** 兜底安装前重新校验 sha256，避免残留或被替换的安装包直接拉起安装器。 */
    private static void verifyPendingInstall(final Activity act, final File apk, final String expectSha) {
        if (pendingVerifyRunning) {
            return;
        }
        pendingVerifyRunning = true;
        new Thread(new Runnable() {
            @Override
            public void run() {
                boolean ok = false;
                try {
                    ok = expectSha != null && expectSha.length() == 64
                            && expectSha.equalsIgnoreCase(sha256(apk));
                } catch (Throwable ignored) {
                }
                final boolean verified = ok;
                UI.post(new Runnable() {
                    @Override
                    public void run() {
                        pendingVerifyRunning = false;
                        if (!isAlive(act)) {
                            return;
                        }
                        if (!verified) {
                            try { apk.delete(); } catch (Throwable ignored) {}
                            prefs(act).edit().putString(K_PENDING_FILE, "")
                                    .putString(K_PENDING_SHA, "").apply();
                            I18n.makeToast(act, "安装包校验失败（sha256 不一致），已删除", Toast.LENGTH_LONG).show();
                            return;
                        }
                        if (canInstall(act)) {
                            install(act, apk);
                        } else if (System.currentTimeMillis() - lastPermissionPromptAt > 1500L) {
                            showInstallPermissionDialog(act, false);
                        }
                    }
                });
            }
        }, "osc-update-verify").start();
    }

    /** 兼容旧调用。 */
    public static void promptPendingInstall(Activity act) {
        onResume(act);
    }

    private static boolean canInstall(Activity act) {
        if (Build.VERSION.SDK_INT < 26) {
            return true;
        }
        try {
            return act.getPackageManager().canRequestPackageInstalls();
        } catch (Throwable t) {
            return false;
        }
    }

    private static String apkName(String version) {
        String v = version == null ? "" : version.replaceAll("[^0-9A-Za-z._-]", "_");
        if (v.length() == 0) {
            v = "unknown";
        }
        return "OpenStarCloud-" + v + "-android.apk";
    }

    private static File updatesDir(Activity act) throws IOException {
        File dir = new File(act.getExternalFilesDir(null), "updates");
        if (!dir.exists() && !dir.mkdirs()) {
            throw new IOException("无法创建下载目录");
        }
        return dir;
    }

    /** 动画结果窗口点击“下载并安装”时调用：沿用现有权限与下载/安装流程。 */
    public static void startDownloadFromDialog(final Activity act, final Info info) {
        if (act == null || info == null) {
            return;
        }
        startDownload(act, info);
    }

    /** 下载前先要安装权限；未授权时记住待下载信息。 */
    private static void startDownload(final Activity act, final Info info) {
        if (!canInstall(act)) {
            rememberWaitingDownload(act, info);
            showInstallPermissionDialog(act, true);
            return;
        }
        downloadNow(act, info);
    }

    private static void rememberWaitingDownload(Activity act, Info info) {
        try {
            File target = new File(updatesDir(act), apkName(info.version));
            prefs(act).edit()
                    .putBoolean(K_WAIT_DOWNLOAD, true)
                    .putString(K_WAIT_VERSION, info.version)
                    .putString(K_WAIT_URL, info.downloadUrl)
                    .putString(K_WAIT_SHA, info.sha256)
                    .putLong(K_WAIT_SIZE, info.size)
                    .putString(K_PENDING_FILE, target.getAbsolutePath())
                    .putString(K_PENDING_VERSION, info.version)
                    .apply();
        } catch (Throwable ignored) {
        }
    }

    private static Info loadWaitingInfo(SharedPreferences sp) {
        Info info = new Info();
        info.version = sp.getString(K_WAIT_VERSION, "");
        info.downloadUrl = sp.getString(K_WAIT_URL, "");
        info.sha256 = sp.getString(K_WAIT_SHA, "").toLowerCase();
        info.size = sp.getLong(K_WAIT_SIZE, 0L);
        if (info.version.length() == 0 || info.downloadUrl.length() == 0) {
            return null;
        }
        info.fileName = apkName(info.version);
        return info;
    }

    private static void showInstallPermissionDialog(final Activity act, final boolean forDownload) {
        lastPermissionPromptAt = System.currentTimeMillis();
        new AlertDialog.Builder(act)
                .setTitle(I18n.tr(act, "需要安装权限"))
                .setMessage("需要允许安装未知应用才能完成更新。\n\n"
                        + "请在系统设置中允许 OpenStarCloud 安装应用，返回后会自动继续。")
                .setPositiveButton(I18n.tr(act, "去设置"), new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        openUnknownSources(act);
                    }
                })
                .setNegativeButton(I18n.tr(act, "取消"), new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        if (forDownload) {
                            prefs(act).edit().putBoolean(K_WAIT_DOWNLOAD, false).apply();
                            I18n.makeToast(act, I18n.tr(act, "未授权安装，更新未开始"), Toast.LENGTH_LONG).show();
                        }
                    }
                })
                .show();
    }

    private static void openUnknownSources(Activity act) {
        try {
            Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + act.getPackageName()));
            act.startActivity(i);
        } catch (Throwable t) {
            try {
                act.startActivity(new Intent(Settings.ACTION_SECURITY_SETTINGS));
            } catch (Throwable t2) {
                I18n.makeToast(act, "请手动到系统设置允许安装未知应用", Toast.LENGTH_LONG).show();
            }
        }
    }

    private static Thread customThread;
    private static volatile boolean customCancel;
    private static volatile HttpURLConnection customConn;

    private static void downloadNow(final Activity act, final Info info) {
        try {
            File dir = updatesDir(act);
            final File target = new File(dir, apkName(info.version));
            if (target.exists() && !target.delete()) {
                throw new IOException("旧安装包无法覆盖：" + target.getName());
            }
            prefs(act).edit()
                    .putBoolean(K_WAIT_DOWNLOAD, false)
                    .putString(K_PENDING_SHA, info.sha256)
                    .putLong(K_PENDING_SIZE, info.size)
                    .putString(K_PENDING_FILE, target.getAbsolutePath())
                    .putString(K_PENDING_VERSION, info.version)
                    .apply();

            final ProgressDialog d = new ProgressDialog(act);
            d.setTitle(I18n.tr(act, "正在下载更新"));
            d.setMessage("OpenStarCloud " + info.version);
            d.setProgressStyle(ProgressDialog.STYLE_HORIZONTAL);
            d.setMax(100);
            d.setProgress(0);
            d.setCancelable(true);
            d.setButton(DialogInterface.BUTTON_NEGATIVE, I18n.tr(act, "取消"),
                    new DialogInterface.OnClickListener() {
                        @Override
                        public void onClick(DialogInterface dialog, int which) {
                            cancelCustomDownload(act);
                        }
                    });
            d.setOnCancelListener(new DialogInterface.OnCancelListener() {
                @Override
                public void onCancel(DialogInterface dialog) {
                    cancelCustomDownload(act);
                }
            });
            dismissProgress();
            progressDialog = d;
            d.show();

            customCancel = false;
            customThread = new Thread(new Runnable() {
                @Override
                public void run() {
                    HttpURLConnection conn = null;
                    java.io.InputStream in = null;
                    java.io.OutputStream out = null;
                    try {
                        customConn = UpdateSsl.open(info.downloadUrl, 20000, 30000);
                        conn = customConn;
                        conn.setRequestMethod("GET");
                        conn.setRequestProperty("Accept", "application/vnd.android.package-archive,*/*");
                        int code = conn.getResponseCode();
                        if (code != 200) {
                            throw new IOException("更新服务返回 HTTP " + code);
                        }
                        long total = conn.getContentLength();
                        if (total <= 0) total = info.size;
                        in = conn.getInputStream();
                        out = new java.io.BufferedOutputStream(new java.io.FileOutputStream(target));
                        byte[] buf = new byte[64 * 1024];
                        long done = 0;
                        int lastPct = -1;
                        int n;
                        while ((n = in.read(buf)) > 0) {
                            if (customCancel) {
                                try { out.close(); } catch (Throwable ignored) {}
                                target.delete();
                                return;
                            }
                            out.write(buf, 0, n);
                            done += n;
                            if (total > 0) {
                                final int pct = (int) Math.min(100, done * 100 / total);
                                if (pct != lastPct) {
                                    lastPct = pct;
                                    UI.post(new Runnable() {
                                        @Override
                                        public void run() {
                                            if (progressDialog != null) progressDialog.setProgress(pct);
                                        }
                                    });
                                }
                            }
                        }
                        out.flush();
                        out.close();
                        out = null;
                        if (customCancel) {
                            target.delete();
                            return;
                        }
                        if (info.sha256 == null || info.sha256.length() != 64) {
                            target.delete();
                            throw new IOException("更新清单缺少 sha256，已拒绝安装");
                        }
                        String actual = sha256(target);
                        if (!info.sha256.equalsIgnoreCase(actual)) {
                            target.delete();
                            throw new IOException("安装包 sha256 校验失败，已删除");
                        }
                        if (!apkSupportsDevice(target)) {
                            target.delete();
                            throw new IOException("此安装包不支持当前设备架构，已删除");
                        }
                        UI.post(new Runnable() {
                            @Override
                            public void run() {
                                dismissProgress();
                                notifyUpdateReady(act, info.version);
                                if (isAlive(act)) {
                                    if (canInstall(act)) {
                                        install(act, target);
                                    } else {
                                        showInstallPermissionDialog(act, false);
                                    }
                                }
                            }
                        });
                    } catch (final Exception e) {
                        try { if (target.exists()) target.delete(); } catch (Throwable ignored) {}
                        if (customCancel) return;
                        final String msg = friendlyError(e);
                        UI.post(new Runnable() {
                            @Override
                            public void run() {
                                dismissProgress();
                                saveUpdateError(act, msg);
                                I18n.makeToast(act, "更新下载失败：" + msg, Toast.LENGTH_LONG).show();
                            }
                        });
                    } finally {
                        try { if (in != null) in.close(); } catch (Throwable ignored) {}
                        try { if (out != null) out.close(); } catch (Throwable ignored) {}
                        if (conn != null) conn.disconnect();
                        customConn = null;
                    }
                }
            }, "osc-update-download");
            customThread.start();
            I18n.makeToast(act, "开始下载 " + info.version, Toast.LENGTH_LONG).show();
        } catch (Exception e) {
            dismissProgress();
            I18n.makeToast(act, "下载失败：" + friendlyError(e), Toast.LENGTH_LONG).show();
        }
    }

    private static void cancelCustomDownload(Activity act) {
        customCancel = true;
        HttpURLConnection c = customConn;
        if (c != null) {
            try { c.disconnect(); } catch (Throwable ignored) {}
        }
        dismissProgress();
        prefs(act).edit().putString(K_PENDING_FILE, "")
                .putString(K_PENDING_SHA, "").apply();
        I18n.makeToast(act, I18n.tr(act, "已取消下载"), Toast.LENGTH_SHORT).show();
    }

    private static void showDownloadProgress(final Activity act, final long id, String version) {
        dismissProgress();
        final ProgressDialog d = new ProgressDialog(act);
        d.setTitle(I18n.tr(act, "正在下载更新"));
        d.setMessage("OpenStarCloud " + version);
        d.setProgressStyle(ProgressDialog.STYLE_HORIZONTAL);
        d.setMax(100);
        d.setProgress(0);
        d.setCancelable(true);
        d.setButton(DialogInterface.BUTTON_NEGATIVE, "取消", new DialogInterface.OnClickListener() {
            @Override
            public void onClick(DialogInterface dialog, int which) {
                cancelDownload(act, id);
            }
        });
        d.setOnCancelListener(new DialogInterface.OnCancelListener() {
            @Override
            public void onCancel(DialogInterface dialog) {
                cancelDownload(act, id);
            }
        });
        d.show();
        progressDialog = d;
        progressDownloadId = id;
        progressTick = new Runnable() {
            @Override
            public void run() {
                if (progressDialog != d || progressDownloadId != id) {
                    return;
                }
                DownloadManager dm = (DownloadManager) act.getSystemService(Context.DOWNLOAD_SERVICE);
                if (dm == null) {
                    dismissProgress();
                    return;
                }
                DownloadManager.Query q = new DownloadManager.Query().setFilterById(id);
                Cursor c = null;
                try {
                    c = dm.query(q);
                    if (c != null && c.moveToFirst()) {
                        int status = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                        long done = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
                        long total = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
                        if (total > 0) {
                            d.setProgress((int) (done * 100 / total));
                        }
                        if (status == DownloadManager.STATUS_SUCCESSFUL
                                || status == DownloadManager.STATUS_FAILED) {
                            dismissProgress();
                            return;
                        }
                    }
                } catch (Throwable ignored) {
                } finally {
                    if (c != null) c.close();
                }
                UI.postDelayed(this, 500);
            }
        };
        UI.post(progressTick);
    }

    private static void dismissProgress() {
        if (progressTick != null) {
            UI.removeCallbacks(progressTick);
            progressTick = null;
        }
        progressDownloadId = -1L;
        ProgressDialog d = progressDialog;
        progressDialog = null;
        if (d != null) {
            try {
                d.dismiss();
            } catch (Throwable ignored) {
            }
        }
    }

    private static void cancelDownload(Activity act, long id) {
        dismissProgress();
        try {
            DownloadManager dm = (DownloadManager) act.getSystemService(Context.DOWNLOAD_SERVICE);
            if (dm != null) {
                dm.remove(id);
            }
        } catch (Throwable ignored) {
        }
        prefs(act).edit().remove(K_DL_ID)
                .putString(K_PENDING_FILE, "")
                .putString(K_PENDING_SHA, "")
                .apply();
        I18n.makeToast(act, I18n.tr(act, "已取消下载"), Toast.LENGTH_SHORT).show();
    }

    @SuppressLint("UnspecifiedRegisterReceiverFlag")
    private static synchronized void registerDownloadReceiver(final Context ctx) {
        if (dlReceiver != null) {
            return;
        }
        dlReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(final Context context, Intent intent) {
                if (intent == null
                        || !DownloadManager.ACTION_DOWNLOAD_COMPLETE.equals(intent.getAction())) {
                    return;
                }
                final long id = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1L);
                final long expected = prefs(context).getLong(K_DL_ID, -1L);
                if (id <= 0 || id != expected) {
                    return;
                }
                new Thread(new Runnable() {
                    @Override
                    public void run() {
                        handleDownloadFinished(context, id);
                    }
                }, "osc-update-download").start();
            }
        };
        IntentFilter f = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
        if (Build.VERSION.SDK_INT >= 33) {
            ctx.registerReceiver(dlReceiver, f, Context.RECEIVER_EXPORTED);
        } else {
            ctx.registerReceiver(dlReceiver, f);
        }
    }

    private static synchronized void unregisterDownloadReceiver(Context ctx) {
        if (dlReceiver == null) {
            return;
        }
        try {
            ctx.unregisterReceiver(dlReceiver);
        } catch (IllegalArgumentException ignored) {
        }
        dlReceiver = null;
    }

    private static void handleDownloadFinished(final Context ctx, long id) {
        final SharedPreferences sp = prefs(ctx);
        final String expectSha = sp.getString(K_PENDING_SHA, "");
        final String path = sp.getString(K_PENDING_FILE, "");
        final String version = sp.getString(K_PENDING_VERSION, "");
        String error = null;
        File apk = null;

        DownloadManager dm = (DownloadManager) ctx.getSystemService(Context.DOWNLOAD_SERVICE);
        if (dm == null) {
            error = "系统下载服务不可用";
        } else {
            DownloadManager.Query q = new DownloadManager.Query();
            q.setFilterById(id);
            Cursor c = null;
            try {
                c = dm.query(q);
                if (c == null || !c.moveToFirst()) {
                    error = "找不到下载记录";
                } else {
                    int status = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                    if (status != DownloadManager.STATUS_SUCCESSFUL) {
                        error = "下载未完成（状态 " + status + "）";
                    } else if (path.length() == 0) {
                        error = "找不到安装包路径";
                    } else {
                        apk = new File(path);
                        if (!apk.exists()) {
                            error = "安装包文件丢失";
                        } else if (expectSha.length() != 64) {
                            error = "更新服务未提供 sha256，已拒绝安装";
                        } else if (!expectSha.equalsIgnoreCase(sha256(apk))) {
                            error = "安装包校验失败（sha256 不一致），已删除";
                            apk.delete();
                        }
                    }
                }
            } catch (Exception e) {
                error = "校验安装包失败：" + e.getMessage();
            } finally {
                if (c != null) c.close();
            }
        }

        if (error != null) {
            sp.edit().remove(K_DL_ID).putString(K_PENDING_FILE, "").apply();
            unregisterDownloadReceiver(ctx.getApplicationContext());
            final String msg = error;
            UI.post(new Runnable() {
                @Override
                public void run() {
                    dismissProgress();
                    I18n.makeToast(ctx, "更新下载失败：" + msg, Toast.LENGTH_LONG).show();
                }
            });
            return;
        }

        final File file = apk;
        final String ver = version;
        UI.post(new Runnable() {
            @Override
            public void run() {
                dismissProgress();
                notifyUpdateReady(ctx, ver);
                Activity act = hostActivity.get();
                if (isAlive(act)) {
                    if (canInstall(act)) {
                        install(act, file);
                    } else {
                        showInstallPermissionDialog(act, false);
                        I18n.makeToast(act, I18n.tr(act, "需要允许安装未知应用才能完成更新"), Toast.LENGTH_LONG).show();
                    }
                } else {
                    notifyUpdateReady(ctx, ver);
                }
            }
        });
    }

    private static boolean apkSupportsDevice(File apk) {
        if (apk == null || !apk.isFile()) return false;
        ZipFile zf = null;
        try {
            zf = new ZipFile(apk);
            for (String abi : Build.SUPPORTED_ABIS) {
                if (abi == null) continue;
                String prefix = "lib/" + abi + "/";
                java.util.Enumeration<? extends ZipEntry> en = zf.entries();
                while (en.hasMoreElements()) {
                    ZipEntry e = en.nextElement();
                    if (e.getName().startsWith(prefix) && e.getName().endsWith("libopenlist.so")) {
                        return true;
                    }
                }
            }
        } catch (Throwable ignored) {
        } finally {
            if (zf != null) try { zf.close(); } catch (Throwable ignored) {}
        }
        return false;
    }

    private static void install(Activity act, File apk) {
        if (!apkSupportsDevice(apk)) {
            try { apk.delete(); } catch (Throwable ignored) {}
            I18n.makeToast(act, "此安装包不支持当前设备架构，已删除", Toast.LENGTH_LONG).show();
            return;
        }
        if (!canInstall(act)) {
            showInstallPermissionDialog(act, false);
            return;
        }
        try {
            Uri uri;
            if (Build.VERSION.SDK_INT >= 24) {
                uri = FileProvider.getUriForFile(act,
                        BuildConfig.APPLICATION_ID + ".fileprovider", apk);
            } else {
                // Android 7.0 之前系统安装器不支持 content://，只认 file://
                try { apk.setReadable(true, false); } catch (Throwable ignored) {}
                uri = Uri.fromFile(apk);
            }
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(uri, "application/vnd.android.package-archive");
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            act.startActivity(i);
            try {
                NotificationManager nm = (NotificationManager) act.getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null) {
                    nm.cancel(NOTIFY_ID + 1);
                }
            } catch (Throwable ignored) {
            }
            prefs(act).edit()
                    .remove(K_DL_ID)
                    .putString(K_PENDING_FILE, "")
                    .putString(K_PENDING_SHA, "")
                    .apply();
        } catch (Throwable e) {
            showInstallerMissing(act, apk);
        }
    }

    private static void showInstallerMissing(final Activity act, final File apk) {
        new AlertDialog.Builder(act)
                .setTitle(I18n.tr(act, "无法拉起安装器"))
                .setMessage("系统没有可处理 APK 安装的应用。\n\n安装包位置：\n" + apk.getAbsolutePath())
                .setPositiveButton(I18n.tr(act, "打开安装包所在目录"), new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        openApkFolder(act, apk);
                    }
                })
                .setNegativeButton("关闭", null)
                .show();
    }

    private static void openApkFolder(Activity act, File apk) {
        File dir = apk.getParentFile();
        try {
            Uri uri;
            if (Build.VERSION.SDK_INT >= 24) {
                uri = FileProvider.getUriForFile(act,
                        BuildConfig.APPLICATION_ID + ".fileprovider", dir);
            } else {
                if (dir != null) {
                    try { dir.setReadable(true, false); } catch (Throwable ignored) {}
                }
                uri = Uri.fromFile(dir);
            }
            Intent i = new Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, "resource/folder")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            act.startActivity(i);
        } catch (Throwable t) {
            I18n.makeToast(act, "安装包目录：" + (dir == null ? "" : dir.getAbsolutePath()),
                    Toast.LENGTH_LONG).show();
        }
    }

    private static void notifyUpdateReady(Context ctx, String version) {
        ensureChannel(ctx);
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) {
            return;
        }
        Intent open = new Intent(ctx, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pi = PendingIntent.getActivity(ctx, 2, open, flags);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(ctx, CHANNEL_ID)
                : new Notification.Builder(ctx);
        b.setSmallIcon(android.R.drawable.stat_sys_download_done)
                .setContentTitle("OpenStarCloud " + version + " " + I18n.tr(ctx, "已下载"))
                .setContentText(I18n.tr(ctx, "点按安装"))
                .setAutoCancel(true)
                .setContentIntent(pi);
        nm.notify(NOTIFY_ID + 1, b.build());
    }

    // ---------------- 24 小时定时 ----------------

    /** 注册 24 小时重复检查（AlarmManager，进程被杀也会触发）。 */
    public static void scheduleDailyCheck(Context ctx) {
        try {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            if (am == null) {
                return;
            }
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= 23) {
                flags |= PendingIntent.FLAG_IMMUTABLE;
            }
            PendingIntent pi = PendingIntent.getBroadcast(ctx, 0,
                    new Intent(ctx, UpdateCheckReceiver.class), flags);
            am.setInexactRepeating(AlarmManager.ELAPSED_REALTIME_WAKEUP,
                    SystemClock.elapsedRealtime() + INTERVAL_MS, INTERVAL_MS, pi);
        } catch (Throwable ignored) {
            // 定时失败不影响启动检查与手动检查
        }
    }

    /** 供 UpdateCheckReceiver 调用的后台检查：发现新版发通知。 */
    public static void backgroundCheck(final Context ctx) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    Info info = fetch();
                    prefs(ctx).edit()
                            .putLong(K_LAST_CHECK, System.currentTimeMillis()).apply();
                    if (info.isNewerThanInstalled()) {
                        notifyUpdateAvailable(ctx, info);
                    }
                } catch (Exception ignored) {
                    // 后台检查失败静默，下一次启动/手动再试
                }
                scheduleDailyCheck(ctx);
            }
        }, "osc-update-bg").start();
    }

    // ---------------- 通知 ----------------

    private static void ensureChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < 26) {
            return;
        }
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null || nm.getNotificationChannel(CHANNEL_ID) != null) {
            return;
        }
        NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "版本更新",
                NotificationManager.IMPORTANCE_DEFAULT);
        ch.setDescription("OpenStarCloud 新版本提醒");
        nm.createNotificationChannel(ch);
    }

    private static void notifyUpdateAvailable(Context ctx, Info info) {
        ensureChannel(ctx);
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) {
            return;
        }
        Intent open = new Intent(ctx, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pi = PendingIntent.getActivity(ctx, 1, open, flags);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(ctx, CHANNEL_ID)
                : new Notification.Builder(ctx);
        b.setSmallIcon(android.R.drawable.stat_sys_download_done)
                .setContentTitle("OpenStarCloud 有新版本 " + info.version)
                .setContentText(info.notesFor(ctx).isEmpty() ? "点击查看更新" : info.notesFor(ctx).get(0))
                .setAutoCancel(true)
                .setContentIntent(pi);
        nm.notify(NOTIFY_ID, b.build());
    }

    // ---------------- 工具 ----------------

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREF, Context.MODE_PRIVATE);
    }

    static String sha256(File f) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        FileInputStream in = new FileInputStream(f);
        try {
            byte[] buf = new byte[256 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) {
                md.update(buf, 0, n);
            }
        } finally {
            in.close();
        }
        StringBuilder sb = new StringBuilder();
        for (byte b : md.digest()) {
            sb.append(String.format("%02x", b & 0xff));
        }
        return sb.toString();
    }

    public static String humanSize(long n) {
        if (n <= 0) {
            return "未知";
        }
        double v = n;
        String[] units = {"B", "KB", "MB", "GB"};
        int i = 0;
        while (v >= 1024 && i < units.length - 1) {
            v /= 1024.0;
            i++;
        }
        return String.format("%.1f %s", v, units[i]);
    }
}
