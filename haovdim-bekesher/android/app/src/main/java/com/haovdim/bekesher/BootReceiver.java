package com.haovdim.bekesher;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** מחזיר את בדיקת ההתראות לפעולה אחרי הפעלה מחדש של הטלפון או עדכון האפליקציה. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        FeedJobService.schedule(context);
    }
}
