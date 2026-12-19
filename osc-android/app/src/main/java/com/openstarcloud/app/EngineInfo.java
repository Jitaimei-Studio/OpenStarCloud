package com.openstarcloud.app;

import android.content.Context;
import android.webkit.WebSettings;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** lite 变体：读取系统 WebView 的 Chromium 主版本。 */
public final class EngineInfo {

    private static final Pattern CHROME = Pattern.compile("Chrome/(\\d+)");
    private static volatile int sMajor = -1;

    private EngineInfo() {
    }

    public static int webViewMajor(Context ctx) {
        if (sMajor >= 0) {
            return sMajor;
        }
        int major = 0;
        try {
            String ua = WebSettings.getDefaultUserAgent(ctx);
            Matcher m = CHROME.matcher(ua == null ? "" : ua);
            if (m.find()) {
                major = Integer.parseInt(m.group(1));
            }
        } catch (Throwable ignored) {
        }
        sMajor = major;
        return major;
    }

    public static boolean isLegacy(Context ctx) {
        int major = webViewMajor(ctx);
        return major > 0 && major < 37;
    }

    public static String describe(Context ctx) {
        int major = webViewMajor(ctx);
        String base = major > 0 ? "系统 WebView (Chromium " + major + ")" : "系统 WebView";
        if (major > 0 && major < 37) {
            return base + " · 建议升级 WebView 或使用完整版";
        }
        return base;
    }
}
