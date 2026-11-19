import { Capacitor, registerPlugin } from '@capacitor/core';

const GROUND = { dark: '#121a17', light: '#f2f5f1' } as const;

interface SystemBarsPlugin { set(o: { light: boolean; color: string }): Promise<void> }
const SystemBars = Capacitor.getPlatform() === 'android' ? registerPlugin<SystemBarsPlugin>('SystemBars') : null;

/** Aplica el tema a toda la app: tokens CSS, color de la barra del navegador y barras del sistema. */
export function applyTheme(theme: 'dark' | 'light') {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', GROUND[theme]);
  void SystemBars?.set({ light: theme === 'light', color: GROUND[theme] }).catch(() => {});
}
