package com.openstarcloud.app;

import java.io.File;
import java.net.URLDecoder;

/** 下载文件名解析（纯 Java，可普通 JVM 单测）。 */
public final class DownloadNaming {

    private static final int MAX_LEN = 120;

    private DownloadNaming() {
    }

    public static String parse(String contentDisposition, String url, long timestamp) {
        String name = fromContentDisposition(contentDisposition);
        if (isEmpty(name)) {
            name = fromUrl(url);
        }
        if (isEmpty(name)) {
            name = "openstarc-" + timestamp;
        }
        return sanitize(name);
    }

    public static String fromContentDisposition(String cd) {
        if (cd == null || cd.length() == 0) {
            return null;
        }
        String lower = cd.toLowerCase();
        int star = lower.indexOf("filename*=");
        if (star >= 0) {
            String rest = cd.substring(star + "filename*=".length()).trim();
            int semi = rest.indexOf(';');
            if (semi >= 0) {
                rest = rest.substring(0, semi);
            }
            rest = unquote(rest.trim());
            int quote = rest.indexOf("''");
            if (quote >= 0) {
                rest = rest.substring(quote + 2);
            }
            return decode(rest);
        }
        int plain = lower.indexOf("filename=");
        if (plain >= 0) {
            String rest = cd.substring(plain + "filename=".length()).trim();
            int semi = rest.indexOf(';');
            if (semi >= 0) {
                rest = rest.substring(0, semi);
            }
            return decode(unquote(rest.trim()));
        }
        return null;
    }

    public static String fromUrl(String url) {
        if (url == null || url.length() == 0) {
            return null;
        }
        String s = url;
        int hash = s.indexOf('#');
        if (hash >= 0) {
            s = s.substring(0, hash);
        }
        int q = s.indexOf('?');
        if (q >= 0) {
            s = s.substring(0, q);
        }
        int slash = s.lastIndexOf('/');
        if (slash < 0 || slash == s.length() - 1) {
            return null;
        }
        return decode(s.substring(slash + 1));
    }

    public static String sanitize(String name) {
        if (name == null) {
            return "";
        }
        String s = name.replaceAll("[\\\\/:*?\"<>|\\x00-\\x1f]", "_").trim();
        s = s.replaceAll("[. ]+$", "");
        if (s.length() == 0) {
            return "";
        }
        if (s.length() > MAX_LEN) {
            int dot = s.lastIndexOf('.');
            if (dot > 0 && s.length() - dot <= 12) {
                String ext = s.substring(dot);
                s = s.substring(0, MAX_LEN - ext.length()) + ext;
            } else {
                s = s.substring(0, MAX_LEN);
            }
        }
        return s;
    }

    /** Downloads 目录里重名时加 -1/-2…，避免 DownloadManager 因目标已存在而失败。 */
    public static String unique(File dir, String name) {
        if (dir == null || name == null || name.length() == 0) {
            return name;
        }
        File f = new File(dir, name);
        if (!f.exists()) {
            return name;
        }
        int dot = name.lastIndexOf('.');
        String base = dot > 0 ? name.substring(0, dot) : name;
        String ext = dot > 0 ? name.substring(dot) : "";
        for (int i = 1; i < 100; i++) {
            String candidate = base + "-" + i + ext;
            if (!new File(dir, candidate).exists()) {
                return candidate;
            }
        }
        return name;
    }

    private static String unquote(String s) {
        if (s.length() >= 2 && s.startsWith("\"") && s.endsWith("\"")) {
            return s.substring(1, s.length() - 1);
        }
        return s;
    }

    private static String decode(String s) {
        try {
            return URLDecoder.decode(s, "UTF-8");
        } catch (Throwable t) {
            return s;
        }
    }

    private static boolean isEmpty(String s) {
        return s == null || s.trim().length() == 0;
    }
}
