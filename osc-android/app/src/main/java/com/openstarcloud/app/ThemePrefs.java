package com.openstarcloud.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.Configuration;

/** 外观偏好：跟随系统 / 深色 / 浅色（只影响 App 外壳，同时注入 Web 主题）。 */
public final class ThemePrefs {

    public static final String SYSTEM = "system";
    public static final String DARK = "dark";
    public static final String LIGHT = "light";
    private static final String PREFS = "osc_settings";
    private static final String KEY_THEME = "theme_mode";

    private ThemePrefs() {
    }

    public static String getMode(Context ctx) {
        String m = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .getString(KEY_THEME, SYSTEM);
        if (DARK.equals(m) || LIGHT.equals(m)) {
            return m;
        }
        return SYSTEM;
    }

    public static void setMode(Context ctx, String mode) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().putString(KEY_THEME, mode).apply();
    }

    public static boolean isDark(Context ctx) {
        String m = getMode(ctx);
        if (DARK.equals(m)) {
            return true;
        }
        if (LIGHT.equals(m)) {
            return false;
        }
        // Android 9 及以下没有可靠的系统深浅色信息，跟随系统时默认深色
        if (android.os.Build.VERSION.SDK_INT <= 28) {
            return true;
        }
        int ui = ctx.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        if (ui == Configuration.UI_MODE_NIGHT_NO) {
            return false;
        }
        // YES 或未定义（读取不到）都回退深色
        return true;
    }

    public static String webTheme(Context ctx) {
        return isDark(ctx) ? "dark" : "light";
    }
}
