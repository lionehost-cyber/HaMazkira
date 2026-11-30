package com.haovdim.bekesher;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Insets;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.inputmethod.EditorInfo;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

/** המסך הראשי: מציג את האפליקציה מהשרת, ומחבר אותה להתראות של הטלפון. */
public class MainActivity extends Activity {
    static final String EXTRA_HASH = "hash";
    private static final int REQ_NOTIF = 8;
    private static final int TEAL = 0xFF0F766E;
    private static volatile boolean visible = false;

    private WebView web;
    private LinearLayout root;
    private View statusPad, navPad;
    private String server;
    private boolean night;

    static boolean isVisible() { return visible; }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        night = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        Notifier.ensureChannels(this);
        buildRoot();
        server = Prefs.server(this);
        if (server.isEmpty()) showSetup(null);
        else showWeb(hashOf(getIntent()));
        askNotificationPermission();
    }

    private int bg() { return night ? 0xFF0F1418 : 0xFFF4F6F8; }

    /** מבנה המסך: פס עליון בצבע האפליקציה, תוכן, ורווח למקלדת/פס הניווט. */
    private void buildRoot() {
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(bg());
        statusPad = new View(this);
        statusPad.setBackgroundColor(TEAL);
        navPad = new View(this);
        navPad.setBackgroundColor(bg());
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v, ins) -> {
                Insets s = ins.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                Insets ime = ins.getInsets(WindowInsets.Type.ime());
                v.setPadding(s.left, 0, s.right, 0);
                setHeight(statusPad, s.top);
                setHeight(navPad, Math.max(s.bottom, ime.bottom));
                return WindowInsets.CONSUMED;
            });
        }
    }

    private static void setHeight(View v, int h) {
        ViewGroup.LayoutParams lp = v.getLayoutParams();
        if (lp != null && lp.height != h) { lp.height = h; v.setLayoutParams(lp); }
    }

    private void setContent(View content) {
        root.removeAllViews();
        root.addView(statusPad, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0));
        root.addView(content, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        root.addView(navPad, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0));
        root.requestApplyInsets();
    }

    // ---------- מסך הגדרת כתובת השרת ----------
    private void showSetup(String error) {
        destroyWeb();
        int pad = dp(24);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER_HORIZONTAL);
        box.setPadding(pad, dp(48), pad, pad);
        box.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);

        TextView title = new TextView(this);
        title.setText(R.string.app_name);
        title.setTextSize(26);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setTextColor(night ? 0xFFE6EDF2 : 0xFF17202A);
        title.setGravity(Gravity.CENTER);
        box.addView(title);

        TextView sub = new TextView(this);
        sub.setText("הקלידו את כתובת השרת של האפליקציה.\nאת הכתובת מקבלים ממנהל האפליקציה בבית החולים.");
        sub.setTextSize(15);
        sub.setTextColor(night ? 0xFF9AA8B4 : 0xFF5F6B77);
        sub.setGravity(Gravity.CENTER);
        sub.setPadding(0, dp(8), 0, dp(24));
        box.addView(sub);

        EditText input = new EditText(this);
        input.setHint("https://staff.hospital.org");
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        input.setTextDirection(View.TEXT_DIRECTION_LTR);
        input.setSingleLine(true);
        input.setImeOptions(EditorInfo.IME_ACTION_GO);
        input.setText(Prefs.normalizeServer(getString(R.string.default_server)) == null ? "" : getString(R.string.default_server));
        box.addView(input, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        TextView err = new TextView(this);
        err.setTextColor(0xFFB42318);
        err.setText(error == null ? "" : error);
        err.setPadding(0, dp(8), 0, dp(8));
        box.addView(err);

        Button go = new Button(this);
        go.setText("המשך");
        go.setBackgroundTintList(android.content.res.ColorStateList.valueOf(TEAL));
        go.setTextColor(0xFFFFFFFF);
        Runnable submit = () -> {
            String url = Prefs.normalizeServer(input.getText().toString());
            if (url == null) { err.setText("הכתובת לא תקינה"); return; }
            Prefs.setServer(this, url);
            server = url;
            showWeb(null);
        };
        go.setOnClickListener(v -> submit.run());
        input.setOnEditorActionListener((v, a, e) -> { submit.run(); return true; });
        box.addView(go, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(52)));
        setContent(box);
    }

    // ---------- האפליקציה עצמה ----------
    private void showWeb(String hash) {
        destroyWeb();
        web = new WebView(this);
        web.setBackgroundColor(bg());
        WebSettings ws = web.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setMediaPlaybackRequiresUserGesture(false);
        ws.setUserAgentString(ws.getUserAgentString() + " HaOvdimApp/Android");
        CookieManager.getInstance().setAcceptCookie(true);
        web.addJavascriptInterface(new Bridge(), "AndroidApp");
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (sameServer(u)) return false;
                openExternal(u);
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError error) {
                if (req.isForMainFrame()) showOffline();
            }
        });
        setContent(web);
        web.loadUrl(server + "/" + (hash == null || hash.isEmpty() ? "" : "#" + hash));
    }

    private boolean sameServer(Uri u) {
        Uri s = Uri.parse(server);
        return u.getHost() != null && u.getHost().equalsIgnoreCase(s.getHost()) && u.getPort() == s.getPort();
    }

    private void showOffline() {
        String html = "<html dir=rtl><body style='font-family:sans-serif;text-align:center;padding:48px 24px;background:"
                + (night ? "#0F1418;color:#E6EDF2" : "#F4F6F8;color:#17202A") + "'>"
                + "<h2>אין חיבור לשרת</h2><p style='color:#5F6B77'>בדקו את החיבור לאינטרנט ונסו שוב.</p>"
                + "<p dir=ltr style='color:#5F6B77'>" + android.text.TextUtils.htmlEncode(server) + "</p>"
                + "<button style='font-size:17px;padding:12px 28px;border:0;border-radius:10px;background:#0F766E;color:#fff' onclick='AndroidApp.retry()'>נסו שוב</button>"
                + "<p><button style='font-size:15px;padding:10px 20px;border:1px solid #ccc;border-radius:10px;background:none;color:inherit' onclick='AndroidApp.changeServer()'>שינוי כתובת השרת</button></p>"
                + "</body></html>";
        if (web != null) web.loadDataWithBaseURL(server + "/offline", html, "text/html", "UTF-8", null);
    }

    private void destroyWeb() {
        if (web != null) {
            root.removeView(web);
            web.destroy();
            web = null;
        }
    }

    private static String hashOf(Intent i) {
        return i == null ? null : i.getStringExtra(EXTRA_HASH);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String hash = hashOf(intent);
        if (hash != null && web != null) web.evaluateJavascript("window.hbNavigate&&hbNavigate(" + JSONObject.quote(hash) + ")", null);
    }

    @Override
    protected void onResume() {
        super.onResume();
        visible = true;
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm != null) nm.cancelAll();
    }

    @Override
    protected void onPause() {
        visible = false;
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        destroyWeb();
        super.onDestroy();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else moveTaskToBack(true);
    }

    private void askNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIF);
        }
    }

    private void openNotificationSettings() {
        Intent i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
        try { startActivity(i); } catch (ActivityNotFoundException e) {
            startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
        }
    }

    private void openExternal(Uri u) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, u));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "לא נמצאה אפליקציה שיכולה לפתוח את הקישור", Toast.LENGTH_SHORT).show();
        }
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    /** פונקציות שהאפליקציה מהשרת יכולה לקרוא: window.AndroidApp.* */
    private class Bridge {
        @JavascriptInterface
        public void setFeed(String token, String lastId) {
            long id = 0;
            try { id = Long.parseLong(lastId); } catch (NumberFormatException ignored) {}
            Prefs.setFeed(getApplicationContext(), token, id);
            FeedJobService.schedule(getApplicationContext());
        }

        @JavascriptInterface
        public void clearFeed() {
            Prefs.clearFeed(getApplicationContext());
            FeedJobService.cancel(getApplicationContext());
        }

        @JavascriptInterface
        public String feedToken() { return Prefs.token(getApplicationContext()); }

        @JavascriptInterface
        public boolean notificationsEnabled() {
            NotificationManager nm = getSystemService(NotificationManager.class);
            return nm != null && nm.areNotificationsEnabled();
        }

        @JavascriptInterface
        public void requestNotifications() {
            runOnUiThread(() -> {
                if (notificationsEnabled()) {
                    Toast.makeText(MainActivity.this, "ההתראות מאושרות ✓", Toast.LENGTH_SHORT).show();
                } else if (Build.VERSION.SDK_INT >= 33 && shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS)) {
                    askNotificationPermission();
                } else if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
                        && !getSharedPreferences("hb", MODE_PRIVATE).getBoolean("askedNotif", false)) {
                    getSharedPreferences("hb", MODE_PRIVATE).edit().putBoolean("askedNotif", true).apply();
                    askNotificationPermission();
                } else {
                    openNotificationSettings();
                }
            });
        }

        @JavascriptInterface
        public void openNotificationSettings() { runOnUiThread(MainActivity.this::openNotificationSettings); }

        @JavascriptInterface
        public void retry() { runOnUiThread(() -> showWeb(null)); }

        @JavascriptInterface
        public void changeServer() {
            runOnUiThread(() -> new AlertDialog.Builder(MainActivity.this)
                    .setTitle("שינוי כתובת השרת")
                    .setMessage("תצטרכו להתחבר שוב אחרי שינוי הכתובת.")
                    .setPositiveButton("שינוי", (d, w) -> {
                        Prefs.clearServer(getApplicationContext());
                        FeedJobService.cancel(getApplicationContext());
                        server = "";
                        showSetup(null);
                    })
                    .setNegativeButton("ביטול", null)
                    .show());
        }
    }
}
