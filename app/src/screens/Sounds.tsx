import { useEffect, useRef, useState } from 'react';
import { Square, AudioWaveform, Bird, Bug, CloudRain, Droplets, Flame, Music, Plus, Trash2, Volume1, Waves, Wind } from 'lucide-react';
import { audio } from '../lib/audio';
import { deleteCustom, listCustom, putCustom, type CustomSound } from '../lib/customSounds';
import { SOUNDS } from '../lib/sounds';
import { getState, setState, uid, useStore } from '../lib/store';
import { stopAllSounds } from '../lib/actions';
import { useT } from '../lib/i18n';
import type { BreakBehavior } from '../lib/types';
import { Segmented, Slider, Switch } from '../ui';

const NATURE_ICON: Record<string, typeof Bird> = {
  pajaros: Bird, fuego: Flame, agua: Droplets, lluvia: CloudRain, olas: Waves, viento: Wind, grillos: Bug,
};

export function Sounds() {
  const t = useT();
  const mixer = useStore((s) => s.mixer);
  const settings = useStore((s) => s.settings);
  const [custom, setCustom] = useState<CustomSound[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { void listCustom().then(setCustom).catch(() => setCustom([])); }, []);

  const volumeOf = (id: string) => mixer.volumes[id] ?? SOUNDS.find((s) => s.id === id)?.defaultVolume ?? 0.6;

  const toggle = (id: string) => {
    const on = !getState().mixer.on[id]; // estado actual, no el del último render (doble toque rápido)
    setState((x) => ({
      ...x, mixer: { ...x.mixer, on: { ...x.mixer.on, [id]: on } },
      // en plena sesión, la sesión recuerda qué suena
      active: x.active && { ...x.active, soundIds: on ? [...new Set([...x.active.soundIds, id])] : x.active.soundIds.filter((k) => k !== id) },
    }));
    if (on) {
      audio.setMaster(mixer.master);
      audio.play(id, volumeOf(id)).catch(() => {
        setError(t.sounds.playFail);
        setState((x) => ({ ...x, mixer: { ...x.mixer, on: { ...x.mixer.on, [id]: false } } }));
      });
    } else audio.stop(id);
  };

  const setVolume = (id: string, v: number) => {
    setState((x) => ({ ...x, mixer: { ...x.mixer, volumes: { ...x.mixer.volumes, [id]: v } } }));
    audio.setVolume(id, v);
  };

  const setMaster = (v: number) => {
    setState((x) => ({ ...x, mixer: { ...x.mixer, master: v } }));
    audio.ensure();
    audio.setMaster(v);
  };

  const setSetting = (patch: Partial<typeof settings>) => {
    setState((x) => ({ ...x, settings: { ...x.settings, ...patch } }));
    const st = getState();
    if (st.active?.mode === 'TIMERS') audio.scheduleSession(st.active.startedAt, st.active.blocks, st.settings.breakBehavior, st.settings.chimeVolume);
  };

  const importFile = async (f: File) => {
    setError(null);
    if (f.size > 60 * 1024 * 1024) { setError(t.sounds.tooBig); return; }
    const c: CustomSound = { id: `custom-${uid()}`, name: f.name.replace(/\.[^.]+$/, ''), blob: f };
    try {
      await putCustom(c);
      setCustom((xs) => [...xs, c]);
      toggle(c.id);
    } catch {
      setError(t.sounds.saveFail);
    }
  };

  const removeCustom = async (id: string) => {
    audio.forget(id);
    await deleteCustom(id);
    setCustom((xs) => xs.filter((x) => x.id !== id));
    setState((x) => { const on = { ...x.mixer.on }; delete on[id]; return { ...x, mixer: { ...x.mixer, on } }; });
  };

  const active = [...SOUNDS.filter((s) => mixer.on[s.id]).map((s) => ({ id: s.id, name: t.sounds.names[s.id] })),
    ...custom.filter((c) => mixer.on[c.id]).map((c) => ({ id: c.id, name: c.name }))];

  return (
    <div className="screen">
      <h1>{t.sounds.title}</h1>
      <div className="split"><div className="col-main">
      <div className="master">
        <Volume1 size={20} />
        <Slider value={mixer.master} onChange={setMaster} label={t.sounds.master} />
      </div>

      <h2>{t.sounds.nature}</h2>
      <div className="nature-grid">
        {SOUNDS.filter((s) => s.group === 'nature').map((s) => {
          const Icon = NATURE_ICON[s.id] ?? Music;
          return (
            <button key={s.id} type="button" className="nature" aria-pressed={!!mixer.on[s.id]} onClick={() => toggle(s.id)}>
              <Icon strokeWidth={1.6} />{t.sounds.names[s.id]}
            </button>
          );
        })}
      </div>

      <h2>{t.sounds.noises}</h2>
      <div className="list">
        {SOUNDS.filter((s) => s.group === 'noise').map((s) => (
          <div className="row" key={s.id}>
            <AudioWaveform size={20} color={mixer.on[s.id] ? 'var(--ember)' : 'var(--ink-3)'} />
            <div className="row-main"><div>{t.sounds.names[s.id]}</div><p className="faint">{t.sounds.notes[s.id]}</p></div>
            <Switch checked={!!mixer.on[s.id]} onChange={() => toggle(s.id)} label={t.sounds.names[s.id]} />
          </div>
        ))}
      </div>

      </div><aside className="col-side">
      <div className="mix-title">
        <h2 className="side-first">{t.sounds.playingNow}</h2>
        {active.length > 0 && <button type="button" className="btn btn-ghost" onClick={stopAllSounds}><Square size={14} /> {t.sounds.stopAll}</button>}
      </div>
      {active.length === 0 ? (
        <p className="empty">{t.sounds.emptyMix}</p>
      ) : active.map((a) => (
        <div className="mix-row" key={a.id}>
          <div className="mix-head">
            <div className="row-main">{a.name}</div>
            <span className="mix-vol num">{Math.round(volumeOf(a.id) * 100)}</span>
          </div>
          <Slider value={volumeOf(a.id)} onChange={(v) => setVolume(a.id, v)} label={t.sounds.volumeOf(a.name)} />
        </div>
      ))}

      <h2>{t.sounds.yours}</h2>
      <p className="faint" style={{ marginBottom: 10 }}>{t.sounds.importHint}</p>
      <div className="list">
        {custom.map((c) => (
          <div className="row" key={c.id}>
            <Music size={20} color={mixer.on[c.id] ? 'var(--ember)' : 'var(--ink-3)'} />
            <div className="row-main" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</div>
            <button type="button" className="icon-btn" aria-label={t.sounds.remove(c.name)} onClick={() => removeCustom(c.id)}><Trash2 size={17} /></button>
            <Switch checked={!!mixer.on[c.id]} onChange={() => toggle(c.id)} label={c.name} />
          </div>
        ))}
      </div>
      <input ref={fileRef} type="file" accept="audio/*,video/mp4,.mp4,.m4a,.mp3" hidden
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importFile(f); }} />
      <button type="button" className="btn btn-block" style={{ marginTop: 12 }} onClick={() => fileRef.current?.click()}><Plus size={17} /> {t.sounds.import}</button>
      {error && <p style={{ color: 'var(--danger)', marginTop: 10 }}>{error}</p>}

      <h2>{t.sounds.chimes}</h2>
      <div className="mix-row" style={{ borderBottom: 0 }}>
        <div className="mix-head"><div className="row-main">{t.sounds.chimeVolume}</div>
          <button type="button" className="btn btn-ghost" onClick={() => audio.previewChime('study_end', settings.chimeVolume)}>{t.sounds.test}</button></div>
        <Slider value={settings.chimeVolume} label={t.sounds.chimeVolume}
          onChange={(v) => setSetting({ chimeVolume: v })} />
      </div>
      <p className="muted" style={{ margin: '14px 0 10px' }}>{t.sounds.duringBreaks}</p>
      <Segmented<BreakBehavior> value={settings.breakBehavior}
        onChange={(v) => setSetting({ breakBehavior: v })}
        options={[{ value: 'CONTINUE', label: t.sounds.keep }, { value: 'DUCK', label: t.sounds.duck }, { value: 'STOP', label: t.sounds.mute }]} />
      </aside></div>
    </div>
  );
}
