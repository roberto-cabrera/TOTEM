import { useCallback, useEffect, useState } from 'react';
import { AudioLines, BarChart3, Download as DownloadIcon, PawPrint, Settings as Cog, Timer, Users } from 'lucide-react';
import { FEATURES } from './config';
import { Download } from './screens/Download';
import { Capacitor } from '@capacitor/core';
import { checkGuardIntegrity, startDistraction, stopAllSounds, tick } from './lib/actions';
import { guard } from './lib/guard';
import { useT } from './lib/i18n';
import { levelFor, progressSeconds } from './lib/levels';
import { resumePack } from './lib/pack';
import { getState, useStore } from './lib/store';
import { applyTheme } from './lib/theme';
import { Splash } from './Splash';
import { Focus } from './screens/Focus';
import { Pack } from './screens/Pack';
import { Session } from './screens/Session';
import { Settings } from './screens/Settings';
import { Sounds } from './screens/Sounds';
import { Stats } from './screens/Stats';
import { Summary } from './screens/Summary';
import { Totem } from './screens/Totem';

export type Tab = 'focus' | 'sounds' | 'pack' | 'download' | 'totem' | 'stats' | 'settings';

const IS_WEB = Capacitor.getPlatform() === 'web' && !(typeof window !== 'undefined' && window.totem);

const TABS: { id: Tab; Icon: typeof Timer }[] = [
  { id: 'focus', Icon: Timer },
  { id: 'sounds', Icon: AudioLines },
  ...(FEATURES.pack ? [{ id: 'pack' as Tab, Icon: Users }] : []),
  ...(IS_WEB ? [{ id: 'download' as Tab, Icon: DownloadIcon }] : []),
  { id: 'totem', Icon: PawPrint },
  { id: 'stats', Icon: BarChart3 },
  { id: 'settings', Icon: Cog },
];

export default function App() {
  const t = useT();
  const [tab, setTab] = useState<Tab>(() => (FEATURES.pack && getState().pack ? 'pack' : 'focus'));
  const active = useStore((s) => s.active);
  const summaryId = useStore((s) => s.summaryId);
  const celebrated = useStore((s) => s.celebratedLevel);
  const level = useStore((s) => levelFor(progressSeconds(s.sessions)).def.level);
  const lang = useStore((s) => s.settings.lang);
  const theme = useStore((s) => s.settings.theme);
  const [splash, setSplash] = useState(true);
  const endSplash = useCallback(() => setSplash(false), []);

  useEffect(() => { document.documentElement.lang = lang; window.totem?.setLang(lang); }, [lang]);
  useEffect(() => { applyTheme(theme); }, [theme]);

  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'visible') { tick(); void checkGuardIntegrity(); if (FEATURES.pack) resumePack(); }
      // Android: fuera de una sesión no hay ninguna pantalla desde la que parar el sonido si la
      // app queda en segundo plano, así que se apaga al salir
      else if (Capacitor.getPlatform() === 'android' && !getState().active) stopAllSounds();
    };
    document.addEventListener('visibilitychange', onVis);
    // Android: «Abrir igualmente» en la pantalla de bloqueo nativa
    const off = guard.onDistraction((start) => startDistraction(start));
    return () => { document.removeEventListener('visibilitychange', onVis); off(); };
  }, []);

  const content = active ? <Session />
    : summaryId || level > celebrated ? <Summary />
      : (
        <div className="app">
          {tab === 'focus' && <Focus go={setTab} />}
          {tab === 'sounds' && <Sounds />}
          {tab === 'pack' && FEATURES.pack && <Pack />}
          {tab === 'download' && <Download />}
          {tab === 'totem' && <Totem />}
          {tab === 'stats' && <Stats />}
          {tab === 'settings' && <Settings />}
          <div className="tabbar">
            <div className="brand" aria-hidden="true"><img src="./logo.png" alt="" /><span>TOTEM</span></div>
            <nav aria-label="TOTEM" style={{ ['--tabs' as string]: TABS.length }}>
              {TABS.map(({ id, Icon }) => (
                <button key={id} type="button" className="tab" aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
                  <Icon size={22} strokeWidth={1.8} /><span>{t.tabs[id]}</span>
                </button>
              ))}
            </nav>
          </div>
        </div>
      );

  return (
    <>
      {content}
      {splash && <Splash onDone={endSplash} />}
    </>
  );
}
