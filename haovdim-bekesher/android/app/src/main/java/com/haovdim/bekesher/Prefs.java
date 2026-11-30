package com.haovdim.bekesher;

import android.content.Context;
import android.content.SharedPreferences;

/** הגדרות שנשמרות בטלפון: כתובת השרת והטוקן למשיכת התראות. */
final class Prefs {
    private Prefs() {}

    private static SharedPreferences p(Context c) {
        return c.getSharedPreferences("hb", Context.MODE_PRIVATE);
    }

    static String server(Context c) {
        String s = p(c).getString("server", "");
        if (s.isEmpty() && !ignoreDefault(c)) s = normalizeServer(c.getString(R.string.default_server));
        return s == null ? "" : s;
    }

    static void setServer(Context c, String url) {
        p(c).edit().putString("server", url).apply();
    }

    static String token(Context c) { return p(c).getString("token", ""); }
    static long lastId(Context c) { return p(c).getLong("lastId", 0); }

    static void setFeed(Context c, String token, long lastId) {
        p(c).edit().putString("token", token).putLong("lastId", lastId).apply();
    }

    static void setLastId(Context c, long id) { p(c).edit().putLong("lastId", id).apply(); }

    static void clearFeed(Context c) {
        p(c).edit().remove("token").remove("lastId").apply();
    }

    static void clearServer(Context c) {
        p(c).edit().remove("server").putBoolean("ignoreDefault", true).apply();
        clearFeed(c);
    }

    static boolean ignoreDefault(Context c) { return p(c).getBoolean("ignoreDefault", false); }

    /** "hospital.org" -> "https://hospital.org", בלי "/" בסוף. מחזיר null אם הכתובת לא תקינה. */
    static String normalizeServer(String raw) {
        if (raw == null) return null;
        String s = raw.trim();
        if (s.isEmpty()) return null;
        if (!s.matches("(?i)^https?://.*")) s = "https://" + s;
        while (s.endsWith("/")) s = s.substring(0, s.length() - 1);
        android.net.Uri u = android.net.Uri.parse(s);
        if (u.getHost() == null || u.getHost().isEmpty()) return null;
        return s;
    }
}
