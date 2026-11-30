package com.haovdim.bekesher;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * בודק ברקע אם יש התראות חדשות בשרת ומציג אותן.
 * שתי עבודות: בדיקה מהירה (כל 2–5 דקות כשהטלפון ער) וגיבוי קבוע כל 15 דקות.
 * כשהטלפון במצב שינה עמוקה (Doze) אנדרואיד עשוי לדחות את הבדיקה.
 */
public class FeedJobService extends JobService {
    private static final int JOB_PERIODIC = 1;
    private static final int JOB_QUICK = 2;

    static void schedule(Context c) {
        JobScheduler js = c.getSystemService(JobScheduler.class);
        if (js == null || Prefs.token(c).isEmpty()) return;
        ComponentName cn = new ComponentName(c, FeedJobService.class);
        js.schedule(new JobInfo.Builder(JOB_PERIODIC, cn)
                .setPeriodic(15 * 60 * 1000L)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(true)
                .build());
        scheduleQuick(c);
    }

    private static void scheduleQuick(Context c) {
        JobScheduler js = c.getSystemService(JobScheduler.class);
        if (js == null || Prefs.token(c).isEmpty()) return;
        js.schedule(new JobInfo.Builder(JOB_QUICK, new ComponentName(c, FeedJobService.class))
                .setMinimumLatency(2 * 60 * 1000L)
                .setOverrideDeadline(5 * 60 * 1000L)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(true)
                .build());
    }

    static void cancel(Context c) {
        JobScheduler js = c.getSystemService(JobScheduler.class);
        if (js != null) { js.cancel(JOB_PERIODIC); js.cancel(JOB_QUICK); }
    }

    @Override
    public boolean onStartJob(JobParameters params) {
        new Thread(() -> {
            poll(getApplicationContext());
            if (params.getJobId() == JOB_QUICK) scheduleQuick(getApplicationContext());
            jobFinished(params, false);
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true;
    }

    /** מושך התראות חדשות. בטוח לקריאה מכל חוט שאינו חוט הממשק. */
    static synchronized void poll(Context c) {
        String server = Prefs.server(c);
        String token = Prefs.token(c);
        if (server.isEmpty() || token.isEmpty()) return;
        HttpURLConnection conn = null;
        try {
            URL url = new URL(server + "/api/native/feed?after=" + Prefs.lastId(c));
            conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(15000);
            conn.setRequestProperty("Authorization", "Bearer " + token);
            conn.setRequestProperty("Accept", "application/json");
            int code = conn.getResponseCode();
            if (code == 401) { Prefs.clearFeed(c); cancel(c); return; }
            if (code != 200) return;
            JSONObject json = new JSONObject(read(conn.getInputStream()));
            JSONArray items = json.optJSONArray("items");
            // אם האפליקציה פתוחה מול העיניים – ההודעות כבר מוצגות בתוכה
            if (items != null && !MainActivity.isVisible()) {
                for (int i = 0; i < items.length(); i++) Notifier.show(c, items.getJSONObject(i));
            }
            Prefs.setLastId(c, json.optLong("lastId", Prefs.lastId(c)));
        } catch (Exception ignored) {
            // אין רשת / השרת לא זמין – ננסה שוב בפעם הבאה
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static String read(InputStream in) throws java.io.IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        return out.toString("UTF-8");
    }
}
