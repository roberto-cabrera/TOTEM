package app.totem.estudio;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.HashSet;
import java.util.Set;

/** Estado de la sesión de enfoque compartido entre el plugin y los servicios. Persiste en SharedPreferences. */
public final class FocusState {
    private static final String PREFS = "totem_focus";

    public boolean active;
    public boolean strict;
    public Set<String> blocked = new HashSet<>();
    public String allowed;          // app liberada con «Abrir igualmente»
    public long openStart;          // inicio de la distracción en curso (0 si no hay)
    public JSONArray distractions = new JSONArray();
    public boolean guardLost;
    public int prevFilter = -1;     // filtro de interrupciones antes de la sesión
    public String lang = "es";

    private final SharedPreferences prefs;
    private static FocusState instance;

    private FocusState(Context ctx) {
        prefs = ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        active = prefs.getBoolean("active", false);
        strict = prefs.getBoolean("strict", false);
        blocked = new HashSet<>(prefs.getStringSet("blocked", new HashSet<>()));
        allowed = prefs.getString("allowed", null);
        openStart = prefs.getLong("openStart", 0);
        guardLost = prefs.getBoolean("guardLost", false);
        prevFilter = prefs.getInt("prevFilter", -1);
        lang = prefs.getString("lang", "es");
        try {
            distractions = new JSONArray(prefs.getString("distractions", "[]"));
        } catch (Exception e) {
            distractions = new JSONArray();
        }
    }

    public static synchronized FocusState get(Context ctx) {
        if (instance == null) instance = new FocusState(ctx);
        return instance;
    }

    public synchronized void save() {
        prefs.edit()
            .putBoolean("active", active)
            .putBoolean("strict", strict)
            .putStringSet("blocked", new HashSet<>(blocked))
            .putString("allowed", allowed)
            .putLong("openStart", openStart)
            .putString("distractions", distractions.toString())
            .putBoolean("guardLost", guardLost)
            .putInt("prevFilter", prevFilter)
            .putString("lang", lang)
            .apply();
    }

    public synchronized void begin(Set<String> apps, boolean strictMode, String language) {
        lang = "en".equals(language) ? "en" : "es";
        active = true;
        strict = strictMode;
        blocked = new HashSet<>(apps);
        allowed = null;
        openStart = 0;
        distractions = new JSONArray();
        guardLost = false;
        save();
    }

    public synchronized void end() {
        closeDistraction(System.currentTimeMillis());
        active = false;
        allowed = null;
        save();
    }

    public synchronized void closeDistraction(long now) {
        if (openStart > 0) {
            try {
                JSONObject o = new JSONObject();
                o.put("start", openStart);
                o.put("end", now);
                distractions.put(o);
            } catch (Exception ignored) { }
        }
        openStart = 0;
    }
}
