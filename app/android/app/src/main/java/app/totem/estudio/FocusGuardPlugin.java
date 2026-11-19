package app.totem.estudio;

import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;

import androidx.core.app.NotificationManagerCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

@CapacitorPlugin(name = "FocusGuard")
public class FocusGuardPlugin extends Plugin {
    private static FocusGuardPlugin instance;

    @Override
    public void load() {
        instance = this;
    }

    /** La pantalla de bloqueo avisa a la interfaz cuando se elige «Abrir igualmente». */
    public static void emitDistraction(long start) {
        FocusGuardPlugin p = instance;
        if (p == null) return;
        JSObject o = new JSObject();
        o.put("start", start);
        p.notifyListeners("distraction", o, true);
    }

    @PluginMethod
    public void listApps(PluginCall call) {
        PackageManager pm = getContext().getPackageManager();
        Intent launcher = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        List<ResolveInfo> infos = pm.queryIntentActivities(launcher, 0);
        Set<String> seen = new HashSet<>();
        List<JSObject> apps = new ArrayList<>();
        for (ResolveInfo ri : infos) {
            String pkg = ri.activityInfo.packageName;
            if (pkg.equals(getContext().getPackageName()) || !seen.add(pkg)) continue;
            JSObject o = new JSObject();
            o.put("id", pkg);
            o.put("label", ri.loadLabel(pm).toString());
            apps.add(o);
        }
        Collections.sort(apps, (a, b) -> a.getString("label", "").compareToIgnoreCase(b.getString("label", "")));
        JSObject r = new JSObject();
        r.put("apps", new JSArray(apps));
        call.resolve(r);
    }

    private boolean dndAccess() {
        NotificationManager nm = (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
        return nm.isNotificationPolicyAccessGranted();
    }

    private boolean batteryExempt() {
        PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        return pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
    }

    @PluginMethod
    public void status(PluginCall call) {
        Context ctx = getContext();
        JSObject r = new JSObject();
        r.put("usage", FocusService.hasUsageAccess(ctx));
        r.put("overlay", Settings.canDrawOverlays(ctx));
        r.put("dnd", dndAccess());
        r.put("notifications", NotificationManagerCompat.from(ctx).areNotificationsEnabled());
        r.put("battery", batteryExempt());
        call.resolve(r);
    }

    @PluginMethod
    public void openSetting(PluginCall call) {
        String key = call.getString("key", "");
        Context ctx = getContext();
        Uri pkg = Uri.parse("package:" + ctx.getPackageName());
        Intent i;
        switch (key) {
            case "usage":
                i = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
                if (Build.VERSION.SDK_INT >= 29) i.setData(pkg);
                break;
            case "overlay":
                i = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, pkg);
                break;
            case "dnd":
                i = new Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS);
                break;
            case "notifications":
                i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.getPackageName());
                break;
            case "battery":
                i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkg);
                break;
            default:
                i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg);
        }
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            ctx.startActivity(i);
        } catch (Exception e) {
            // algunos fabricantes no aceptan el paquete en la URI: abrir la lista general
            try {
                Intent general = new Intent(i.getAction()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(general);
            } catch (Exception e2) {
                ctx.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void start(PluginCall call) {
        Context ctx = getContext();
        Set<String> apps = new HashSet<>();
        try {
            JSArray arr = call.getArray("apps", new JSArray());
            for (int i = 0; i < arr.length(); i++) apps.add(arr.getString(i));
        } catch (Exception ignored) { }
        FocusState st = FocusState.get(ctx);
        st.begin(apps, call.getBoolean("strict", false), call.getString("lang", "es"));

        // silenciar notificaciones de otras apps
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm.isNotificationPolicyAccessGranted()) {
            st.prevFilter = nm.getCurrentInterruptionFilter();
            nm.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_PRIORITY);
            st.save();
        }

        Intent svc = new Intent(ctx, FocusService.class);
        try {
            ctx.startForegroundService(svc);
        } catch (Exception ignored) { }
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Context ctx = getContext();
        FocusState st = FocusState.get(ctx);
        st.end();
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (st.prevFilter > 0 && nm.isNotificationPolicyAccessGranted()) nm.setInterruptionFilter(st.prevFilter);
        st.prevFilter = -1;
        st.save();
        ctx.stopService(new Intent(ctx, FocusService.class));
        call.resolve();
    }

    /** Solo lo usa Windows; en Android la decisión se toma en la pantalla de bloqueo. */
    @PluginMethod
    public void allowOnce(PluginCall call) {
        call.resolve();
    }

    @PluginMethod
    public void report(PluginCall call) {
        Context ctx = getContext();
        FocusState st = FocusState.get(ctx);
        JSArray list = new JSArray();
        synchronized (st) {
            JSONArray d = st.distractions;
            for (int i = 0; i < d.length(); i++) list.put(d.opt(i));
            if (st.openStart > 0) {
                JSObject o = new JSObject();
                o.put("start", st.openStart);
                o.put("end", System.currentTimeMillis());
                list.put(o);
            }
        }
        boolean lost = st.guardLost
            || (st.active && !st.blocked.isEmpty() && !(FocusService.hasUsageAccess(ctx) && Settings.canDrawOverlays(ctx)));
        JSObject r = new JSObject();
        r.put("distractions", list);
        r.put("guardLost", lost);
        call.resolve(r);
    }
}
