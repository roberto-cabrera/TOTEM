package app.totem.estudio;

import android.graphics.Color;
import android.view.Window;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Ajusta las barras del sistema al tema de la app (iconos oscuros sobre el tema claro y al revés). */
@CapacitorPlugin(name = "SystemBars")
public class SystemBarsPlugin extends Plugin {
    @PluginMethod
    public void set(PluginCall call) {
        boolean light = call.getBoolean("light", false);
        String color = call.getString("color", "#121a17");
        getActivity().runOnUiThread(() -> {
            Window w = getActivity().getWindow();
            int c = Color.parseColor(color);
            w.setStatusBarColor(c);       // sin efecto en Android 15 (de borde a borde), útil en versiones anteriores
            w.setNavigationBarColor(c);
            WindowInsetsControllerCompat ic = WindowCompat.getInsetsController(w, w.getDecorView());
            ic.setAppearanceLightStatusBars(light);
            ic.setAppearanceLightNavigationBars(light);
            call.resolve();
        });
    }
}
