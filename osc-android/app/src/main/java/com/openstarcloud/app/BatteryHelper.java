package com.openstarcloud.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.widget.Toast;

/** 电池优化白名单：首次引导、状态查询、跳转。 */
public final class BatteryHelper {

    private static final String PREF = "osc_battery";
    private static final String K_PROMPTED = "prompted";

    private BatteryHelper() {
    }

    public static boolean isIgnoring(Context ctx) {
        if (Build.VERSION.SDK_INT < 23) {
            return true;
        }
        try {
            PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
            return pm != null && pm.isIgnoringBatteryOptimizations(ctx.getPackageName());
        } catch (Throwable t) {
            return false;
        }
    }

    /** 首次启动只弹一次；设置页可再次打开。 */
    public static void promptOnce(Activity act) {
        if (Build.VERSION.SDK_INT < 23 || isIgnoring(act)) {
            return;
        }
        SharedPreferences sp = act.getSharedPreferences(PREF, Context.MODE_PRIVATE);
        if (sp.getBoolean(K_PROMPTED, false)) {
            return;
        }
        sp.edit().putBoolean(K_PROMPTED, true).apply();
        showGuide(act, "首次设置");
    }

    public static void showGuide(final Activity act, String titlePrefix) {
        String steps = RomHelper.batterySteps(act);
        new AlertDialog.Builder(act)
                .setTitle(I18n.tr(act, titlePrefix) + " / " + I18n.tr(act, "后台保活"))
                .setMessage(I18n.tr(act, "把省电策略设为【无限制】/【允许后台活动】。") + "\n\n"
                        + RomHelper.vendorLabel() + ":\n" + steps + "\n\n"
                        + I18n.tr(act, "否则锁屏/切后台后系统可能限制文件服务。"))
                .setPositiveButton(I18n.tr(act, "去设置"), new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        requestIgnore(act);
                    }
                })
                .setNegativeButton(I18n.tr(act, "稍后"), new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        I18n.makeToast(act, I18n.tr(act, "可在 设置 → 后台保活 重新打开本引导"),
                                Toast.LENGTH_LONG).show();
                    }
                })
                .show();
    }

    public static void requestIgnore(Activity act) {
        if (Build.VERSION.SDK_INT < 23) {
            I18n.makeToast(act, I18n.tr(act, "当前系统无需电池优化设置"), Toast.LENGTH_SHORT).show();
            return;
        }
        try {
            Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS)
                    .setData(Uri.parse("package:" + act.getPackageName()))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            act.startActivity(i);
        } catch (Throwable t) {
            try {
                act.startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            } catch (Throwable t2) {
                RomHelper.openAppDetails(act);
            }
        }
    }

    public static String statusText(Context ctx) {
        if (Build.VERSION.SDK_INT < 23) {
            return "电池优化：系统无需设置";
        }
        return I18n.tr(ctx, isIgnoring(ctx)
                ? "电池优化白名单：已加入"
                : "电池优化白名单：未加入（点“去设置”设为无限制）");
    }
}
