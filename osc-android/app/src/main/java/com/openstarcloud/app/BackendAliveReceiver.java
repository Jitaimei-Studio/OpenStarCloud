package com.openstarcloud.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

/** AlarmManager 每 15 分钟触发：让服务检查/拉起后端，并安排下一次。 */
public class BackendAliveReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        Context app = context.getApplicationContext();
        AlarmScheduler.schedule(app);
        if (BackendService.isUserStopped()) {
            return;
        }
        try {
            Intent i = new Intent(app, BackendService.class)
                    .setAction(BackendService.ACTION_CHECK);
            if (Build.VERSION.SDK_INT >= 26) {
                app.startForegroundService(i);
            } else {
                app.startService(i);
            }
        } catch (Throwable ignored) {
        }
    }
}
