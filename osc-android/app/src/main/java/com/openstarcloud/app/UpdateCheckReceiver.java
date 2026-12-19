package com.openstarcloud.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * 24 小时定时检查更新的广播出口（AlarmManager → 后台请求 /api/latest）。
 * 发现新版本只发通知，不打扰正在用的用户。
 */
public class UpdateCheckReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        UpdateChecker.backgroundCheck(context.getApplicationContext());
    }
}
