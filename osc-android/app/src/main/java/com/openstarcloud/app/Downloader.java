package com.openstarcloud.app;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.Context;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.util.Log;
import android.widget.Toast;

import java.io.File;

/**
 * 下载接管（0.2.4）：WebView / GeckoView 都走这里。
 *
 * - 用系统 DownloadManager 入队，目标公共 Downloads 目录；
 * - 本机 127.0.0.1 的请求带 Authorization token（/d/ 链接本身有 sign，token 是额外凭据）；
 * - Android 6–9 运行时申请 WRITE_EXTERNAL_STORAGE；Android 5 安装时已授权；
 * - 文件名从 Content-Disposition 或 URL 解析，失败用 openstarc-<时间戳>。
 */
public final class Downloader {

    private static final String TAG = "OpenStarCloud";
    public static final int REQ_WRITE_STORAGE = 2001;

    private static Pending sPending;
    private static String sLastUrl;
    private static long sLastAt;

    private Downloader() {
    }

    private static final class Pending {
        String url;
        String userAgent;
        String contentDisposition;
        String mimeType;
        long length;
    }

    /** /d/ 路径直接判定为下载，交给 DownloadManager，避免 WebView/GeckoView 导航成白页。 */
    public static boolean looksLikeDownload(String url) {
        if (url == null) {
            return false;
        }
        try {
            Uri uri = Uri.parse(url);
            String path = uri.getPath();
            return path != null && path.startsWith("/d/");
        } catch (Throwable t) {
            return false;
        }
    }

    public static void handle(Activity activity, String url, String userAgent,
                              String contentDisposition, String mimeType, long length) {
        if (activity == null || url == null || url.length() == 0) {
            return;
        }
        long now = System.currentTimeMillis();
        if (url.equals(sLastUrl) && now - sLastAt < 1500L) {
            // 同一次点击可能同时触发 shouldOverrideUrlLoading 和 DownloadListener
            return;
        }
        sLastUrl = url;
        sLastAt = now;

        if (needWritePermission(activity)) {
            Pending p = new Pending();
            p.url = url;
            p.userAgent = userAgent;
            p.contentDisposition = contentDisposition;
            p.mimeType = mimeType;
            p.length = length;
            sPending = p;
            androidx.core.app.ActivityCompat.requestPermissions(activity,
                    new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE},
                    REQ_WRITE_STORAGE);
            I18n.makeToast(activity, "需要存储权限才能下载", Toast.LENGTH_SHORT).show();
            return;
        }
        enqueue(activity, url, userAgent, contentDisposition, mimeType, length);
    }

    public static void onRequestPermissionsResult(Activity activity, int requestCode, int[] grantResults) {
        if (requestCode != REQ_WRITE_STORAGE) {
            return;
        }
        Pending p = sPending;
        sPending = null;
        if (p == null) {
            return;
        }
        if (grantResults != null && grantResults.length > 0
                && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
            enqueue(activity, p.url, p.userAgent, p.contentDisposition, p.mimeType, p.length);
        } else {
            I18n.makeToast(activity, "没有存储权限，无法下载", Toast.LENGTH_LONG).show();
        }
    }

    private static boolean needWritePermission(Activity activity) {
        // Android 6.0–9 需要运行时权限；Android 5 安装即授权；Android 10+ DownloadManager 可写公共 Downloads
        if (Build.VERSION.SDK_INT < 23 || Build.VERSION.SDK_INT > 28) {
            return false;
        }
        return activity.checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE)
                != PackageManager.PERMISSION_GRANTED;
    }

    private static void enqueue(Activity activity, String url, String userAgent,
                                String contentDisposition, String mimeType, long length) {
        try {
            String name = DownloadNaming.parse(
                    contentDisposition, url, System.currentTimeMillis());
            File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
            name = DownloadNaming.unique(dir, name);

            DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
            req.setTitle(name);
            req.setDescription("OpenStarCloud");
            if (mimeType != null && mimeType.length() > 0
                    && !"application/octet-stream".equalsIgnoreCase(mimeType)) {
                req.setMimeType(mimeType);
            }
            req.setNotificationVisibility(
                    DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            req.setAllowedOverMetered(true);
            req.setAllowedOverRoaming(false);
            req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);

            if (isLocalHost(url)) {
                String token = LocalAuth.getCachedToken();
                if (token != null && token.length() > 0) {
                    req.addRequestHeader("Authorization", token);
                }
            }
            if (userAgent != null && userAgent.length() > 0) {
                req.addRequestHeader("User-Agent", userAgent);
            }

            DownloadManager dm = (DownloadManager) activity.getSystemService(Context.DOWNLOAD_SERVICE);
            if (dm == null) {
                I18n.makeToast(activity, "系统下载服务不可用", Toast.LENGTH_LONG).show();
                return;
            }
            dm.enqueue(req);
            Log.i(TAG, "[download] enqueued " + name + " len=" + length);
            I18n.makeToast(activity, "已开始下载", Toast.LENGTH_SHORT).show();
        } catch (Throwable t) {
            Log.w(TAG, "[download] enqueue failed: " + t.getClass().getSimpleName());
            I18n.makeToast(activity, "下载失败：" + t.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    private static boolean isLocalHost(String url) {
        try {
            String host = Uri.parse(url).getHost();
            return "127.0.0.1".equals(host) || "localhost".equals(host);
        } catch (Throwable t) {
            return false;
        }
    }
}
