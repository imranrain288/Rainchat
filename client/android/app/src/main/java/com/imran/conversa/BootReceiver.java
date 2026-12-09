package com.imran.conversa;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Restarts Conversa's background presence service after device reboot or app update
 * if the user is still signed in.
 */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return;
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            if (ConversaBackgroundService.hasCredentials(context)) {
                ConversaBackgroundService.startServiceCompat(context);
            }
        }
    }
}
