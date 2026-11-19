package app.totem.estudio;

import android.app.AppOpsManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.Looper;
import android.os.Process;
import android.provider.Settings;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.core.app.NotificationCompat;

/**
 * Servicio en primer plano de la sesión. Mantiene vivo el proceso y, cada medio segundo,
 * mira qué app está delante (datos de uso). Si está en la lista negra, la tapa con la
 * pantalla de bloqueo de TOTEM. No usa el servicio de accesibilidad.
 */
public class FocusService extends Service {
    private static final String CHANNEL = "totem_focus";
    private static final int ID = 4242;
    private static final long POLL_MS = 500;

    private HandlerThread thread;
    private Handler worker;
    private final Handler main = new Handler(Looper.getMainLooper());
    private long lastQuery;
    private String foreground;
    private View overlay;
    private String overlayPkg;
    private int permCheck;
    private volatile long suppressUntil;

    private boolean en() {
        return "en".equals(FocusState.get(this).lang);
    }

    @Override
    public void onCreate() {
        super.onCreate();
        thread = new HandlerThread("totem-guard");
        thread.start();
        worker = new Handler(thread.getLooper());
        lastQuery = System.currentTimeMillis() - 60_000;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, en() ? "Study session" : "Sesión de estudio", NotificationManager.IMPORTANCE_LOW);
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        boolean strict = FocusState.get(this).strict;
        Notification n = new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_totem)
            .setContentTitle(en() ? "Study session in progress" : "Sesión de estudio en curso")
            .setContentText(strict ? (en() ? "Strict Mode on" : "Modo Estricto activo")
                : (en() ? "Apps on your list are blocked" : "Las apps de tu lista están bloqueadas"))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(pi)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .build();
        if (Build.VERSION.SDK_INT >= 34) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        else startForeground(ID, n);

        worker.removeCallbacksAndMessages(null);
        worker.post(this::poll);
        return START_STICKY;
    }

    // ---------- detección ----------

    private void poll() {
        FocusState st = FocusState.get(this);
        if (!st.active) { stopSelf(); return; }
        try {
            if (!st.blocked.isEmpty() && ++permCheck % 10 == 0 && !(hasUsageAccess(this) && Settings.canDrawOverlays(this))) {
                st.guardLost = true;
                st.save();
            }
            String fg = currentForeground();
            if (fg != null) handle(st, fg);
        } catch (Exception ignored) { }
        worker.postDelayed(this::poll, POLL_MS);
    }

    private String currentForeground() {
        UsageStatsManager usm = (UsageStatsManager) getSystemService(Context.USAGE_STATS_SERVICE);
        long now = System.currentTimeMillis();
        UsageEvents events = usm.queryEvents(lastQuery, now);
        UsageEvents.Event e = new UsageEvents.Event();
        while (events.hasNextEvent()) {
            events.getNextEvent(e);
            if (e.getEventType() == UsageEvents.Event.ACTIVITY_RESUMED) foreground = e.getPackageName();
        }
        lastQuery = now - 1000; // pequeño solape: algunos eventos llegan con retraso
        return foreground;
    }

    private void handle(FocusState st, String fg) {
        long now = System.currentTimeMillis();
        boolean own = fg.equals(getPackageName());
        synchronized (st) {
            if (st.allowed != null) {
                if (fg.equals(st.allowed)) {
                    if (st.openStart == 0) { st.openStart = now; st.save(); }
                } else {
                    // salió de la app permitida: termina la distracción y se vuelve a bloquear
                    st.closeDistraction(now);
                    st.allowed = null;
                    st.save();
                }
            }
        }
        boolean blocked = !own && st.blocked.contains(fg) && !fg.equals(st.allowed) && now > suppressUntil;
        if (blocked && !fg.equals(overlayPkg)) main.post(() -> showOverlay(fg));
        if (!blocked && overlay != null) main.post(this::hideOverlay);
    }

    static boolean hasUsageAccess(Context ctx) {
        AppOpsManager ops = (AppOpsManager) ctx.getSystemService(Context.APP_OPS_SERVICE);
        int mode = Build.VERSION.SDK_INT >= 29
            ? ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.getPackageName())
            : ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.getPackageName());
        return mode == AppOpsManager.MODE_ALLOWED;
    }

    // ---------- pantalla de bloqueo ----------

    private int dp(float v) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()));
    }

    private String labelOf(String pkg) {
        try {
            PackageManager pm = getPackageManager();
            ApplicationInfo ai = pm.getApplicationInfo(pkg, 0);
            return pm.getApplicationLabel(ai).toString();
        } catch (Exception e) {
            return pkg;
        }
    }

    private Button button(String text, boolean primary) {
        Button b = new Button(this);
        b.setText(text);
        b.setAllCaps(false);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        b.setTypeface(Typeface.DEFAULT_BOLD);
        b.setTextColor(primary ? 0xFF2B1D0C : 0xFFC9CCBE);
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(20));
        bg.setColor(primary ? 0xFFE9A94F : 0x00000000);
        if (!primary) bg.setStroke(dp(1), 0xFF3A443F);
        b.setBackground(bg);
        b.setMinHeight(dp(56));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(12);
        b.setLayoutParams(lp);
        return b;
    }

    private void showOverlay(String pkg) {
        if (!Settings.canDrawOverlays(this)) return;
        hideOverlay();
        FocusState st = FocusState.get(this);
        boolean english = en();
        String label = labelOf(pkg);

        LinearLayout root = new LinearLayout(this) {
            @Override
            public boolean dispatchKeyEvent(KeyEvent event) {
                if (event.getKeyCode() == KeyEvent.KEYCODE_BACK && event.getAction() == KeyEvent.ACTION_UP) {
                    backToTotem();
                    return true;
                }
                return super.dispatchKeyEvent(event);
            }
        };
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER_VERTICAL);
        root.setBackgroundColor(0xFF121A17);
        root.setPadding(dp(28), dp(48), dp(28), dp(48));
        root.setFocusableInTouchMode(true);

        TextView title = new TextView(this);
        title.setText(english ? label + " is blocked" : label + " está bloqueada");
        title.setTextColor(0xFFF1ECE2);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 28);
        title.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        root.addView(title);

        TextView body = new TextView(this);
        body.setText(st.strict
            ? (english ? "You're in Strict Mode. You can open it when the session ends." : "Estás en Modo Estricto. Podrás abrirla cuando termine la sesión.")
            : (english ? "If you open it, the time you spend there will be subtracted from your study time. The session is not lost."
                       : "Si la abres, el tiempo que pases en ella se descontará de tu estudio. La sesión no se pierde."));
        body.setTextColor(0xFFB9BDAF);
        body.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        body.setLineSpacing(0, 1.25f);
        LinearLayout.LayoutParams blp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        blp.topMargin = dp(14);
        blp.bottomMargin = dp(28);
        body.setLayoutParams(blp);
        root.addView(body);

        Button back = button(english ? "Back to TOTEM" : "Volver a TOTEM", true);
        back.setOnClickListener(v -> backToTotem());
        root.addView(back);

        if (!st.strict) {
            Button allow = button(english ? "Open anyway" : "Abrir igualmente", false);
            allow.setOnClickListener(v -> {
                long now = System.currentTimeMillis();
                synchronized (st) {
                    st.allowed = pkg;
                    st.openStart = now;
                    st.save();
                }
                FocusGuardPlugin.emitDistraction(now);
                hideOverlay();
            });
            root.addView(allow);
        }

        int type = Build.VERSION.SDK_INT >= 26 ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY : WindowManager.LayoutParams.TYPE_PHONE;
        WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT, type,
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN, PixelFormat.OPAQUE);
        WindowManager wm = (WindowManager) getSystemService(WINDOW_SERVICE);
        try {
            wm.addView(root, lp);
            overlay = root;
            overlayPkg = pkg;
            root.requestFocus();
        } catch (Exception ignored) { }
    }

    private void hideOverlay() {
        if (overlay == null) return;
        try { ((WindowManager) getSystemService(WINDOW_SERVICE)).removeView(overlay); } catch (Exception ignored) { }
        overlay = null;
        overlayPkg = null;
    }

    private void backToTotem() {
        suppressUntil = System.currentTimeMillis() + 1500;
        hideOverlay();
        Intent i = new Intent(this, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        try { startActivity(i); } catch (Exception ignored) { }
    }

    @Override
    public void onDestroy() {
        main.post(this::hideOverlay);
        if (thread != null) thread.quitSafely();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
