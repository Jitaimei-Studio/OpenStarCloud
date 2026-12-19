package com.openstarcloud.app;

import android.content.Context;
import android.content.SharedPreferences;

import java.util.Locale;

/** 应用语言：跟随系统 / 简体中文 / English。 */
public final class LanguagePrefs {

    public static final String SYSTEM = "system";
    public static final String ZH = "zh";
    public static final String EN = "en";
    private static final String PREFS = "osc_settings";
    private static final String KEY = "app_language";

    private LanguagePrefs() {
    }

    public static String getMode(Context ctx) {
        String m = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, SYSTEM);
        if (ZH.equals(m) || EN.equals(m)) {
            return m;
        }
        return SYSTEM;
    }

    public static void setMode(Context ctx, String mode) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, mode).apply();
    }

    public static boolean isEnglish(Context ctx) {
        String m = getMode(ctx);
        if (EN.equals(m)) {
            return true;
        }
        if (ZH.equals(m)) {
            return false;
        }
        String lang = Locale.getDefault().getLanguage();
        return !(lang != null && lang.toLowerCase(Locale.ROOT).startsWith("zh"));
    }

    public static String webLang(Context ctx) {
        return isEnglish(ctx) ? "en" : "zh";
    }
}
