package com.openstarcloud.app;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.util.Collections;
import java.util.Enumeration;
import java.util.List;
import java.util.Locale;

/**
 * 局域网地址探测。
 *
 * 优先级：wlan0（Wi-Fi） > eth0（以太网） > ap0/swlan0（热点） > wlan1
 *        > rndis0/usb0（USB 共享） > rmnet（移动网络） > 其他。
 *
 * 热点常见的网关地址 192.168.43.x / 192.168.1.x 都属于 site-local，会被正常选中。
 */
public final class NetUtils {

    public static final class Info {
        public final String ip;
        public final String ifName;
        public final String type;

        Info(String ip, String ifName, String type) {
            this.ip = ip;
            this.ifName = ifName;
            this.type = type;
        }

        public String describe() {
            return type + " · " + ifName;
        }
    }

    private NetUtils() {
    }

    /** 返回最合适的局域网 IPv4；没有则返回 null。 */
    public static Info getLanInfo() {
        Info best = null;
        int bestScore = -1;
        try {
            Enumeration<NetworkInterface> nis = NetworkInterface.getNetworkInterfaces();
            if (nis == null) {
                return null;
            }
            List<NetworkInterface> list = Collections.list(nis);
            for (NetworkInterface ni : list) {
                if (ni == null) {
                    continue;
                }
                boolean up;
                try {
                    up = ni.isUp();
                } catch (Exception e) {
                    up = false;
                }
                if (!up || ni.isLoopback()) {
                    continue;
                }
                String name = ni.getName() == null ? "" : ni.getName().toLowerCase(Locale.US);
                int score = scoreOf(name);
                Enumeration<InetAddress> addrs = ni.getInetAddresses();
                while (addrs != null && addrs.hasMoreElements()) {
                    InetAddress a = addrs.nextElement();
                    if (!(a instanceof Inet4Address)) {
                        continue;
                    }
                    if (a.isLoopbackAddress() || a.isLinkLocalAddress()) {
                        continue;
                    }
                    // 只接受内网地址（10/8、172.16/12、192.168/16），避免展示公网 IPv6/v4
                    if (!a.isSiteLocalAddress()) {
                        continue;
                    }
                    int s = score;
                    if (a.isSiteLocalAddress()) {
                        s += 1;
                    }
                    if (s > bestScore) {
                        bestScore = s;
                        best = new Info(a.getHostAddress(), name, typeOf(name));
                    }
                }
            }
        } catch (Throwable ignored) {
            // 某些 ROM 会抛 SecurityException / SocketException，直接当作无网络
        }
        return best;
    }

    public static String getLanIp() {
        Info info = getLanInfo();
        return info == null ? null : info.ip;
    }

    public static String describe() {
        Info info = getLanInfo();
        return info == null ? "请先连接网络" : info.describe();
    }

    private static int scoreOf(String name) {
        if (name.equals("wlan0")) {
            return 100;
        }
        if (name.equals("eth0") || name.startsWith("eth")) {
            return 96;
        }
        if (name.startsWith("ap") || name.startsWith("swlan") || name.contains("softap")) {
            return 92;
        }
        if (name.startsWith("wlan")) {
            return 88;
        }
        if (name.startsWith("rndis") || name.startsWith("usb")) {
            return 80;
        }
        if (name.startsWith("rmnet") || name.startsWith("ccmni") || name.startsWith("pdp")) {
            return 60;
        }
        if (name.startsWith("p2p")) {
            return 40;
        }
        return 50;
    }

    private static String typeOf(String name) {
        if (name.equals("wlan0")) {
            return "WLAN";
        }
        if (name.startsWith("eth")) {
            return "以太网";
        }
        if (name.startsWith("ap") || name.startsWith("swlan") || name.contains("softap")
                || name.equals("wlan1") || name.equals("wlan2")) {
            return "热点";
        }
        if (name.startsWith("wlan")) {
            return "WLAN";
        }
        if (name.startsWith("rndis") || name.startsWith("usb")) {
            return "USB 共享";
        }
        if (name.startsWith("rmnet") || name.startsWith("ccmni") || name.startsWith("pdp")) {
            return "移动网络";
        }
        if (name.startsWith("p2p")) {
            return "Wi-Fi Direct";
        }
        return "其他";
    }
}
