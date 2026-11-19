import { useEffect, useMemo, useState } from 'react';
import { Archive, ArchiveRestore, Check, Plus, Search, X } from 'lucide-react';
import { guard, normalizeSite, type GuardRequirement } from '../lib/guard';
import { subjectName, useT } from '../lib/i18n';
import { GENERAL_SUBJECT, setState, useStore } from '../lib/store';
import type { BlockedApp, Lang } from '../lib/types';
import { Segmented, Sheet, Switch } from '../ui';
import { SOURCE_URL } from '../config';

export function Settings() {
  const t = useT();
  const subjects = useStore((s) => s.subjects);
  const settings = useStore((s) => s.settings);
  const active = useStore((s) => s.active);
  const [picking, setPicking] = useState(false);
  const [missing, setMissing] = useState<GuardRequirement[]>([]);

  useEffect(() => {
    const refresh = () => { void guard.status().then((s) => setMissing(s.missing)); };
    refresh();
    const onVis = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [settings.lang]);

  const rename = (id: string, name: string) => {
    const n = name.trim();
    if (n) setState((x) => ({ ...x, subjects: x.subjects.map((s) => (s.id === id ? { ...s, name: n } : s)) }));
  };
  const archive = (id: string, archived: boolean) =>
    setState((x) => ({ ...x, subjects: x.subjects.map((s) => (s.id === id ? { ...s, archived } : s)) }));

  return (
    <div className="screen">
      <h1>{t.settings.title}</h1>
      <div className="settings-grid"><section>

      <h2>{t.settings.language}</h2>
      <Segmented<Lang> value={settings.lang}
        onChange={(lang) => setState((x) => ({ ...x, settings: { ...x.settings, lang } }))}
        options={[{ value: 'es', label: 'Español' }, { value: 'en', label: 'English' }]} />

      <h2>{t.settings.appearance}</h2>
      <div className="list">
        <div className="row">
          <div className="row-main"><div>{t.settings.lightTheme}</div><p className="faint">{t.settings.lightThemeHint}</p></div>
          <Switch checked={settings.theme === 'light'} label={t.settings.lightTheme}
            onChange={(on) => setState((x) => ({ ...x, settings: { ...x.settings, theme: on ? 'light' : 'dark' } }))} />
        </div>
      </div>

      </section><section>
      <h2>{guard.kind === 'browser' ? t.focus.blockedSites : t.settings.blockedApps}</h2>
      {guard.kind === 'none' ? (
        <p className="notice">{t.focus.blockingOnlyApps}</p>
      ) : (
        <>
          <p className="faint" style={{ marginBottom: 8 }}>{guard.kind === 'android' ? t.settings.androidHint : guard.kind === 'browser' ? t.settings.browserHint : t.settings.windowsHint}</p>
          <div className="list">
            {settings.blocklist.map((a) => (
              <div className="row" key={a.id}>
                <div className="row-main"><div>{a.label}</div><p className="faint">{a.id}</p></div>
                <button type="button" className="icon-btn" disabled={!!active} aria-label={t.settings.remove(a.label)}
                  onClick={() => setState((x) => ({ ...x, settings: { ...x.settings, blocklist: x.settings.blocklist.filter((b) => b.id !== a.id) } }))}>
                  <X size={18} />
                </button>
              </div>
            ))}
          </div>
          <button type="button" className="btn btn-block" style={{ marginTop: 10 }} disabled={!!active} onClick={() => setPicking(true)}><Plus size={17} /> {guard.kind === 'browser' ? t.settings.chooseSites : t.settings.chooseApps}</button>
          {active && <p className="faint" style={{ marginTop: 8 }}>{t.settings.lockedDuringSession}</p>}
        </>
      )}

      {guard.kind === 'android' && missing.length > 0 && (
        <>
          <h2>{t.settings.permissions}</h2>
          <div className="list">
            {missing.map((m) => (
              <div className="row" key={m.key}>
                <div className="row-main"><div>{m.label}</div><p className="faint">{m.detail}</p></div>
                <button type="button" className="btn" onClick={() => guard.openSetting(m.key)}>{t.focus.enable}</button>
              </div>
            ))}
          </div>
        </>
      )}

      </section><section>
      <h2>{t.settings.subjects}</h2>
      <div className="list">
        {subjects.map((s) => (
          <div className="row" key={s.id}>
            <input className="field" defaultValue={subjectName(s, t)} key={`${s.id}-${settings.lang}`} maxLength={40} aria-label={t.settings.subjectName}
              style={{ background: 'transparent', border: 0, padding: 0, opacity: s.archived ? 0.5 : 1 }}
              onBlur={(e) => { if (e.target.value.trim() !== subjectName(s, t)) rename(s.id, e.target.value); }}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
            {s.id !== GENERAL_SUBJECT && (
              <button type="button" className="icon-btn" aria-label={s.archived ? t.settings.restore : t.settings.archive} onClick={() => archive(s.id, !s.archived)}>
                {s.archived ? <ArchiveRestore size={18} /> : <Archive size={18} />}
              </button>
            )}
          </div>
        ))}
      </div>
      <p className="faint" style={{ marginTop: 8 }}>{t.settings.archivedNote}</p>

      <h2>{t.settings.presence}</h2>
      <Segmented<string> value={String(settings.presenceMinutes)}
        onChange={(v) => setState((x) => ({ ...x, settings: { ...x.settings, presenceMinutes: Number(v) } }))}
        options={[30, 50, 70, 90].map((m) => ({ value: String(m), label: `${m} min` }))} />

      </section><section>
      <h2>{t.settings.account}</h2>
      <p className="notice">{t.settings.guestNote}</p>

      <h2>{t.settings.credits}</h2>
      <p className="faint">{t.settings.license}</p>
      <p className="faint" style={{ marginTop: 8 }}>{t.settings.creditsText}</p>
      <p style={{ marginTop: 10 }}><a className="credits-link" href={SOURCE_URL} target="_blank" rel="noopener noreferrer">{t.settings.sourceLink}</a></p>
      </section></div>

      {picking && <AppPicker current={settings.blocklist} onClose={() => setPicking(false)} />}
    </div>
  );
}

function AppPicker({ current, onClose }: { current: BlockedApp[]; onClose: () => void }) {
  const t = useT();
  const [apps, setApps] = useState<BlockedApp[] | null>(null);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<Record<string, BlockedApp>>(Object.fromEntries(current.map((a) => [a.id, a])));
  const [manual, setManual] = useState('');

  useEffect(() => { void guard.listApps().then(setApps).catch(() => setApps([])); }, []);

  const shown = useMemo(() => {
    const all = [...(apps ?? [])];
    current.forEach((c) => { if (!all.some((a) => a.id === c.id)) all.push(c); });
    const ql = q.toLowerCase();
    return all.filter((a) => a.label.toLowerCase().includes(ql) || a.id.toLowerCase().includes(ql))
      .sort((a, b) => Number(!!sel[b.id]) - Number(!!sel[a.id]) || a.label.localeCompare(b.label));
  }, [apps, q, current, sel]);

  const toggle = (a: BlockedApp) => setSel((s) => { const n = { ...s }; if (n[a.id]) delete n[a.id]; else n[a.id] = a; return n; });

  const addManual = () => {
    const name = guard.kind === 'browser' ? normalizeSite(manual) : manual.trim().replace(/\.exe$/i, '');
    if (!name || (guard.kind === 'browser' && !name.includes('.'))) return;
    const a = { id: name.toLowerCase(), label: name };
    setApps((xs) => [...(xs ?? []), a]);
    setSel((s) => ({ ...s, [a.id]: a }));
    setManual('');
  };

  const save = () => {
    setState((x) => ({ ...x, settings: { ...x.settings, blocklist: Object.values(sel) } }));
    onClose();
  };

  return (
    <Sheet label={t.settings.pickerTitle} onClose={onClose}>
      <h2>{guard.kind === 'browser' ? t.settings.pickerSitesTitle : t.settings.pickerTitle}</h2>
      <div style={{ position: 'relative', margin: '6px 0 10px' }}>
        <Search size={17} style={{ position: 'absolute', left: 12, top: 15, color: 'var(--ink-3)' }} />
        <input className="field" placeholder={t.settings.search} value={q} onChange={(e) => setQ(e.target.value)} style={{ paddingLeft: 38 }} />
      </div>
      {(guard.kind === 'windows' || guard.kind === 'browser') && (
        <>
          <p className="faint" style={{ marginBottom: 8 }}>{guard.kind === 'browser' ? t.settings.browserPickerHint : t.settings.windowsPickerHint}</p>
          <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
            <input className="field" placeholder={guard.kind === 'browser' ? t.settings.sitePlaceholder : t.settings.manualPlaceholder} value={manual} onChange={(e) => setManual(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addManual()} />
            <button type="button" className="btn" onClick={addManual}>{t.settings.add}</button>
          </div>
        </>
      )}
      {apps === null ? <p className="faint">{t.settings.loading}</p> : (
        <div className="list" style={{ maxHeight: '46vh', overflowY: 'auto' }}>
          {shown.map((a) => (
            <button key={a.id} type="button" className="row" onClick={() => toggle(a)}
              style={{ width: '100%', background: 'none', border: 0, borderBottom: '1px solid var(--line)', textAlign: 'left', cursor: 'pointer' }}>
              <div className="row-main"><div>{a.label}</div><p className="faint">{a.id}</p></div>
              {sel[a.id] && <Check size={20} color="var(--ember)" />}
            </button>
          ))}
          {shown.length === 0 && <p className="faint" style={{ padding: 12 }}>{t.settings.noMatch}</p>}
        </div>
      )}
      <div className="sheet-actions">
        <button type="button" className="btn btn-primary" onClick={save}>{t.settings.save(Object.keys(sel).length)}</button>
      </div>
    </Sheet>
  );
}
