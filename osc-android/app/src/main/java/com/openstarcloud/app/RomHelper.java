package com.openstarcloud.app;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.widget.Toast;

/** 厂商 ROM 判断、省电/自启动引导文案与跳转。 */
public final class RomHelper {

    private RomHelper() {
    }

    public static boolean isMiui() {
        String b = (Build.BRAND + " " + Build.MANUFACTURER).toLowerCase();
        return b.contains("xiaomi") || b.contains("redmi") || b.contains("poco");
    }

    public static boolean isColorOs() {
        String b = (Build.BRAND + " " + Build.MANUFACTURER).toLowerCase();
        return b.contains("oppo") || b.contains("realme") || b.contains("oneplus");
    }

    public static boolean isHuawei() {
        String b = (Build.BRAND + " " + Build.MANUFACTURER).toLowerCase();
        return b.contains("huawei") || b.contains("honor");
    }

    public static boolean isVendor() {
        return isMiui() || isColorOs() || isHuawei();
    }

    public static String vendorLabel() {
        if (isMiui()) {
            return "MIUI / HyperOS";
        }
        if (isColorOs()) {
            return "ColorOS / realme UI";
        }
        if (isHuawei()) {
            return "HarmonyOS / EMUI";
        }
        return "原生 Android";
    }

    /** 按要求给出省电策略路径。 */
    public static String batterySteps(android.content.Context ctx) {
        boolean en = ctx != null && LanguagePrefs.isEnglish(ctx);
        if (isMiui()) {
            return en
                    ? "Settings → Apps → Manage apps → OpenStarCloud → Battery saver → No restrictions; also enable Autostart"
                    : "设置 → 应用设置 → 应用管理 → OpenStarCloud → 省电策略 → 无限制；同时打开自启动";
        }
        if (isColorOs()) {
            return en
                    ? "Settings → Battery → App battery management → OpenStarCloud → Allow background activity"
                    : "设置 → 电池 → 应用耗电管理 → OpenStarCloud → 允许后台运行";
        }
        if (isHuawei()) {
            return en
                    ? "Settings → Battery → App launch → Manage manually, allow all"
                    : "设置 → 电池 → 启动管理 → 手动管理，全部允许";
        }
        return en
                ? "Settings → Apps → OpenStarCloud → Battery → Unrestricted"
                : "设置 → 应用 → OpenStarCloud → 电池 → 不限制";
    }

    public static String batterySteps() {
        return batterySteps(null);
    }

    public static void openAppDetails(Activity act) {
        try {
            Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
                    .setData(Uri.parse("package:" + act.getPackageName()))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            act.startActivity(i);
        } catch (Throwable t) {
            I18n.makeToast(act, "请手动到系统设置 → 应用 → OpenStarCloud", Toast.LENGTH_LONG).show();
        }
    }

    /** 尝试打开厂商自启动/后台管理页；失败回退应用详情。 */
    public static void openAutoStart(Activity act) {
        Intent[] candidates;
        if (isMiui()) {
            candidates = new Intent[]{
                    new Intent("miui.intent.action.OP_AUTO_START")
                            .putExtra("package", act.getPackageName()),
                    new Intent().setComponent(new ComponentName(
                            "com.miui.securitycenter",
                            "com.miui.permcenter.autostart.AutoStartManagementActivity")),
                    new Intent().setComponent(new ComponentName(
                            "com.miui.securitycenter",
                            "com.miui.powercenter.PowerSettings"))
            };
        } else if (isHuawei()) {
            candidates = new Intent[]{
                    new Intent().setComponent(new ComponentName(
                            "com.huawei.systemmanager",
                            "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity")),
                    new Intent().setComponent(new ComponentName(
                            "com.huawei.systemmanager",
                            "com.huawei.systemmanager.optimize.process.ProtectActivity"))
            };
        } else if (isColorOs()) {
            candidates = new Intent[]{
                    new Intent().setComponent(new ComponentName(
                            "com.coloros.safecenter",
                            "com.coloros.safecenter.permission.startup.StartupAppListActivity")),
                    new Intent().setComponent(new ComponentName(
                            "com.oplus.safecenter",
                            "com.oplus.safecenter.permission.startup.StartupAppListActivity")),
                    new Intent().setComponent(new ComponentName(
                            "com.coloros.safecenter",
                            "com.coloros.safecenter.startupapp.StartupAppListActivity"))
            };
        } else {
            openAppDetails(act);
            return;
        }
        for (Intent i : candidates) {
            try {
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                if (i.resolveActivity(act.getPackageManager()) != null) {
                    act.startActivity(i);
                    return;
                }
            } catch (Throwable ignored) {
            }
        }
        I18n.makeToast(act, "未找到厂商自启动页，请按设置路径手动开启", Toast.LENGTH_LONG).show();
        openAppDetails(act);
    }
}
