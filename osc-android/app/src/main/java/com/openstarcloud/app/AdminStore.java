package com.openstarcloud.app;

import android.content.Context;
import android.content.SharedPreferences;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;

/**
 * 默认管理员账号信息（App 私有）。
 *
 * - 首次安装固定 admin / 123，供主界面展示与自动登录使用；
 * - 后端在管理员改密后会写 <filesDir>/osc_admin_password（0600），这里以镜像文件为准，
 *   所以用户在管理后台改密后，主界面显示会跟着变化；
 * - 不打印密码，不写通知栏。
 */
public final class AdminStore {

    public static final String DEFAULT_USERNAME = "admin";
    public static final String DEFAULT_PASSWORD = "123";

    private static final String PREFS = "osc_admin";
    private static final String KEY_USER = "username";
    private static final String KEY_PASSWORD = "password";
    private static final String KEY_HINT = "default_account_hint_shown";

    private static String sCachedPassword;
    private static long sCachedMtime = -1L;

    private AdminStore() {
    }

    public static File mirrorFile(Context ctx) {
        return new File(ctx.getFilesDir(), "osc_admin_password");
    }

    public static String getUsername(Context ctx) {
        SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        return sp.getString(KEY_USER, DEFAULT_USERNAME);
    }

    public static String getPassword(Context ctx) {
        File mirror = mirrorFile(ctx);
        long mtime = mirror.exists() ? mirror.lastModified() : -1L;
        if (mtime > 0 && sCachedPassword != null && mtime == sCachedMtime) {
            return sCachedPassword;
        }
        if (mtime > 0) {
            String text = readAll(mirror);
            if (text != null && text.length() > 0) {
                sCachedPassword = text;
                sCachedMtime = mtime;
                savePassword(ctx, text);
                return text;
            }
        }
        SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String pwd = sp.getString(KEY_PASSWORD, DEFAULT_PASSWORD);
        sCachedPassword = pwd;
        sCachedMtime = mtime;
        return pwd;
    }

    /** 首次运行初始化默认值；已有则不改动。 */
    public static void ensureDefaults(Context ctx) {
        SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        SharedPreferences.Editor ed = sp.edit();
        if (!sp.contains(KEY_USER)) {
            ed.putString(KEY_USER, DEFAULT_USERNAME);
        }
        if (!sp.contains(KEY_PASSWORD)) {
            ed.putString(KEY_PASSWORD, DEFAULT_PASSWORD);
        }
        ed.apply();
        File mirror = mirrorFile(ctx);
        if (!mirror.exists() || mirror.length() == 0) {
            writeAll(mirror, sp.getString(KEY_PASSWORD, DEFAULT_PASSWORD));
        }
    }

    private static void savePassword(Context ctx, String pwd) {
        SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        sp.edit().putString(KEY_PASSWORD, pwd).apply();
    }

    public static boolean isHintShown(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_HINT, false);
    }

    public static void markHintShown(Context ctx) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(KEY_HINT, true).apply();
    }

    private static String readAll(File f) {
        FileInputStream in = null;
        try {
            in = new FileInputStream(f);
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[256];
            int n;
            while ((n = in.read(buf)) > 0) {
                bos.write(buf, 0, n);
            }
            return new String(bos.toByteArray(), "UTF-8").trim();
        } catch (Throwable t) {
            return null;
        } finally {
            try {
                if (in != null) in.close();
            } catch (Throwable ignored) {
            }
        }
    }

    private static void writeAll(File f, String text) {
        FileOutputStream out = null;
        try {
            out = new FileOutputStream(f);
            out.write(text.getBytes("UTF-8"));
        } catch (Throwable ignored) {
        } finally {
            try {
                if (out != null) out.close();
            } catch (Throwable ignored) {
            }
        }
    }
}
