package com.haovdim.bekesher;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;

import org.json.JSONObject;

/** הצגת התראות בטלפון. */
final class Notifier {
    static final String CH_IMPORTANT = "important";
    static final String CH_GENERAL = "general";

    private Notifier() {}

    static void ensureChannels(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null) return;
        NotificationChannel imp = new NotificationChannel(CH_IMPORTANT, "הודעות חשובות ותזכורות", NotificationManager.IMPORTANCE_HIGH);
        imp.setDescription("הודעות הנהלה חשובות, אירועים חשובים ותזכורות");
        imp.enableVibration(true);
        NotificationChannel gen = new NotificationChannel(CH_GENERAL, "הודעות", NotificationManager.IMPORTANCE_DEFAULT);
        gen.setDescription("הודעות פרטיות, הודעות הנהלה וצ׳אט");
        nm.createNotificationChannel(imp);
        nm.createNotificationChannel(gen);
    }

    static void show(Context c, JSONObject item) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null || !nm.areNotificationsEnabled()) return;
        ensureChannels(c);
        String title = item.optString("title", "העובדים בקשר");
        String body = item.optString("body", "");
        String url = item.optString("url", "/");
        String tag = item.optString("tag", "n" + item.optLong("id"));
        boolean important = item.optBoolean("important", false);
        String hash = url.contains("#") ? url.substring(url.indexOf('#') + 1) : "";

        Intent open = new Intent(c, MainActivity.class)
                .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP)
                .putExtra(MainActivity.EXTRA_HASH, hash);
        PendingIntent pi = PendingIntent.getActivity(c, tag.hashCode(), open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Notification n = new Notification.Builder(c, important ? CH_IMPORTANT : CH_GENERAL)
                .setSmallIcon(R.drawable.ic_stat)
                .setColor(0xFF0F766E)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setContentIntent(pi)
                .setAutoCancel(true)
                .setWhen(item.optLong("createdAt", System.currentTimeMillis()))
                .setShowWhen(true)
                .setCategory(tag.startsWith("dm") ? Notification.CATEGORY_MESSAGE
                        : tag.startsWith("ev") ? Notification.CATEGORY_REMINDER : Notification.CATEGORY_EVENT)
                .build();
        nm.notify(tag, 0, n);
    }
}
