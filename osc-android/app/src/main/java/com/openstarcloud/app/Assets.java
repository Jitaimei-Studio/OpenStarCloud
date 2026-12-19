package com.openstarcloud.app;

import android.content.Context;
import android.content.res.AssetManager;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;

/**
 * 把 assets/web 下的 ES5 前端解压到 <root>/web。
 * 用 versionCode 做标记，升级 APK 后会自动覆盖一次。
 */
public final class Assets {

    private static final String MARKER = ".osc_web_version";
    private static final int BUFFER = 64 * 1024;

    private Assets() {
    }

    public static void extractIfNeeded(Context ctx, File webDir) throws IOException {
        String want = String.valueOf(BuildConfig.VERSION_CODE);
        File marker = new File(webDir, MARKER);
        if (marker.exists() && want.equals(readText(marker)) && new File(webDir, "index.html").exists()) {
            return;
        }
        if (!webDir.exists() && !webDir.mkdirs()) {
            throw new IOException("无法创建 Web 目录: " + webDir);
        }
        copyDir(ctx.getAssets(), "web", webDir);
        writeText(marker, want);
    }

    private static void copyDir(AssetManager am, String assetPath, File outDir) throws IOException {
        String[] names = am.list(assetPath);
        if (names == null || names.length == 0) {
            return;
        }
        if (!outDir.exists() && !outDir.mkdirs()) {
            throw new IOException("无法创建目录: " + outDir);
        }
        for (int i = 0; i < names.length; i++) {
            String name = names[i];
            String child = assetPath + "/" + name;
            File out = new File(outDir, name);
            String[] sub = am.list(child);
            if (sub != null && sub.length > 0) {
                copyDir(am, child, out);
            } else {
                copyFile(am, child, out);
            }
        }
    }

    private static void copyFile(AssetManager am, String assetPath, File out) throws IOException {
        InputStream in = null;
        FileOutputStream fos = null;
        try {
            in = am.open(assetPath);
            fos = new FileOutputStream(out);
            byte[] buf = new byte[BUFFER];
            int n;
            while ((n = in.read(buf)) > 0) {
                fos.write(buf, 0, n);
            }
        } finally {
            closeQuietly(in);
            closeQuietly(fos);
        }
    }

    private static String readText(File f) {
        FileInputStream in = null;
        try {
            in = new FileInputStream(f);
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[512];
            int n;
            while ((n = in.read(buf)) > 0) {
                bos.write(buf, 0, n);
            }
            return new String(bos.toByteArray(), "UTF-8").trim();
        } catch (Throwable t) {
            return "";
        } finally {
            closeQuietly(in);
        }
    }

    private static void writeText(File f, String text) throws IOException {
        FileOutputStream out = new FileOutputStream(f);
        try {
            out.write(text.getBytes("UTF-8"));
        } finally {
            out.close();
        }
    }

    private static void closeQuietly(Object closeable) {
        try {
            if (closeable instanceof InputStream) {
                ((InputStream) closeable).close();
            } else if (closeable instanceof FileOutputStream) {
                ((FileOutputStream) closeable).close();
            }
        } catch (Throwable ignored) {
        }
    }
}
