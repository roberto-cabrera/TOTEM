import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.totem.estudio',
  appName: 'TOTEM',
  webDir: 'dist',
  backgroundColor: '#121a17',
  android: {
    // el audio y el reloj deben seguir con la app en segundo plano
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    LocalNotifications: { smallIcon: 'ic_stat_totem', iconColor: '#E8A84C' },
  },
};

export default config;
