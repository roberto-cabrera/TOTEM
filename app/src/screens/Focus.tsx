import { useState } from 'react';
import { Minus, Plus, Trash2, Coffee, BookOpen, ShieldCheck, Volume2, ChevronRight } from 'lucide-react';
import type { Tab } from '../App';
import { startSession } from '../lib/actions';
import { audio } from '../lib/audio';
import { guard, type GuardRequirement } from '../lib/guard';
import { subjectName, useT } from '../lib/i18n';
import { fmtHours, levelFor, progressSeconds } from '../lib/levels';
import { studySeconds, totalSeconds } from '../lib/session';
import { setState, TEMPLATES, uid, useStore } from '../lib/store';
import { SOUNDS } from '../lib/sounds';
import type { Block, Mode } from '../lib/types';
import { Animal, LangButton, Segmented, Sheet, Switch } from '../ui';

/** Cifra de minutos editable: se escribe el número exacto (p. ej. 23) y se valida al salir. */
function MinutesInput({ value, max, label, onCommit }: { value: number; max: number; label: string; onCommit: (m: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null) {
      const n = parseInt(draft, 10);
      if (Number.isFinite(n)) onCommit(n);
      setDraft(null);
    }
  };
  return (
    <label className="block-min num">
      <input className="min-input" type="text" inputMode="numeric" pattern="[0-9]*" maxLength={3} aria-label={label}
        value={draft ?? String(value)}
        onFocus={(e) => { setDraft(String(value)); requestAnimationFrame(() => e.target.select()); }}
        onChange={(e) => setDraft(e.target.value.replace(/\D/g, '').slice(0, 3))}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') { setDraft(null); (e.target as HTMLInputElement).blur(); }
          if (e.key === 'ArrowUp') { e.preventDefault(); onCommit(Math.min(max, value + 1)); setDraft(null); }
          if (e.key === 'ArrowDown') { e.preventDefault(); onCommit(Math.max(1, value - 1)); setDraft(null); }
        }} />
      <span className="faint"> min</span>
    </label>
  );
}

/** Editor de bloques encadenados; también lo usa la Manada al crear una sala. */
export function BlockEditor({ blocks, onChange }: { blocks: Block[]; onChange: (b: Block[]) => void }) {
  const t = useT();
  const setMinutes = (i: number, minutes: number) => {
    const b = blocks[i];
    const max = b.type === 'STUDY' ? 180 : 60;
    const min = Math.max(1, Math.min(max, Math.round(minutes)));
    onChange(blocks.map((x, j) => (j === i ? { ...x, seconds: min * 60 } : x)));
  };
  const change = (i: number, delta: number) => setMinutes(i, Math.round(blocks[i].seconds / 60) + delta);
  const add = (type: Block['type']) => {
    if (blocks.length >= 20) return;
    if (type === 'BREAK' && blocks[blocks.length - 1]?.type !== 'STUDY') return;
    onChange([...blocks, { type, seconds: (type === 'STUDY' ? 45 : 10) * 60 }]);
  };
  const remove = (i: number) => {
    const next = blocks.filter((_, j) => j !== i);
    // no puede haber dos pausas seguidas
    onChange(next.filter((b, j) => !(b.type === 'BREAK' && next[j - 1]?.type === 'BREAK')));
  };
  const valid = blocks.some((b) => b.type === 'STUDY');
  return (
    <>
      <div className="blocks">
        {blocks.map((b, i) => (
          <div className="block-row" data-type={b.type} key={i}>
            <span className="block-dot" />
            <span>{t.block[b.type]}</span>
            <button type="button" className="stepper" aria-label={t.focus.minus5} onClick={() => change(i, -1)}><Minus size={16} /></button>
            <MinutesInput value={Math.round(b.seconds / 60)} max={b.type === 'STUDY' ? 180 : 60}
              label={t.focus.minutesOf(t.block[b.type])} onCommit={(m) => setMinutes(i, m)} />
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="stepper" aria-label={t.focus.plus5} onClick={() => change(i, 1)}><Plus size={16} /></button>
              <button type="button" className="stepper" aria-label={t.focus.removeBlock} onClick={() => remove(i)}><Trash2 size={15} /></button>
            </div>
          </div>
        ))}
      </div>
      <div className="block-actions">
        <button type="button" className="btn" onClick={() => add('STUDY')} disabled={blocks.length >= 20}><BookOpen size={17} /> {t.block.STUDY}</button>
        <button type="button" className="btn" onClick={() => add('BREAK')} disabled={blocks.length >= 20 || blocks[blocks.length - 1]?.type !== 'STUDY'}><Coffee size={17} /> {t.block.BREAK}</button>
      </div>
      <p className="faint block-total num">
        {valid ? t.focus.blocksSummary(fmtHours(studySeconds(blocks)), fmtHours(totalSeconds(blocks))) : t.focus.needStudy}
      </p>
    </>
  );
}

export function SubjectChips({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const t = useT();
  const subjects = useStore((s) => s.subjects);
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const name = draft?.trim();
    if (!name) { setDraft(null); return; }
    const existing = subjects.find((s) => s.name.toLowerCase() === name.toLowerCase());
    const id = existing?.id ?? uid();
    if (!existing) setState((x) => ({ ...x, subjects: [...x.subjects, { id, name }] }));
    else if (existing.archived) setState((x) => ({ ...x, subjects: x.subjects.map((s) => (s.id === id ? { ...s, archived: false } : s)) }));
    onChange(id);
    setDraft(null);
  };
  return (
    <div className="chips">
      {subjects.filter((s) => !s.archived).map((s) => (
        <button key={s.id} type="button" className="chip" aria-pressed={s.id === value} onClick={() => onChange(s.id)}>{subjectName(s, t)}</button>
      ))}
      {draft === null ? (
        <button type="button" className="chip" onClick={() => setDraft('')}><Plus size={16} /> {t.focus.addSubject}</button>
      ) : (
        <input className="field" autoFocus placeholder={t.focus.subjectPlaceholder} value={draft} maxLength={40}
          style={{ width: 200, minHeight: 38, borderRadius: 999 }}
          onChange={(e) => setDraft(e.target.value)} onBlur={commit}
          onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setDraft(null); }} />
      )}
    </div>
  );
}

export function Focus({ go }: { go: (tab: Tab) => void }) {
  const t = useT();
  const last = useStore((s) => s.settings.last);
  const subjects = useStore((s) => s.subjects);
  const sessions = useStore((s) => s.sessions);
  const blocklist = useStore((s) => s.settings.blocklist);
  const mixer = useStore((s) => s.mixer);
  const presenceMinutes = useStore((s) => s.settings.presenceMinutes);

  const [mode, setMode] = useState<Mode>(last.mode);
  const [subjectId, setSubjectId] = useState(subjects.some((x) => x.id === last.subjectId && !x.archived) ? last.subjectId : subjects[0].id);
  const [strict, setStrict] = useState(last.strict);
  const [blocks, setBlocks] = useState<Block[]>(last.blocks);
  const [templateId, setTemplateId] = useState<string | null>(last.templateId);
  const [missing, setMissing] = useState<GuardRequirement[] | null>(null);
  const [busy, setBusy] = useState(false);

  const lvl = levelFor(progressSeconds(sessions));
  const activeSounds = SOUNDS.filter((s) => mixer.on[s.id]).map((s) => t.sounds.names[s.id]);
  const customOn = Object.keys(mixer.on).filter((k) => mixer.on[k] && !SOUNDS.some((s) => s.id === k)).length;

  const applyTemplate = (id: string) => {
    const tp = TEMPLATES.find((x) => x.id === id)!;
    setTemplateId(id);
    setBlocks(tp.blocks);
    if (tp.soundIds) {
      // la plantilla Pomodoro trae su ruido, como el vídeo de referencia
      setState((x) => ({ ...x, mixer: { ...x.mixer, on: { ...x.mixer.on, ...Object.fromEntries(tp.soundIds!.map((s) => [s, true])) } } }));
      for (const s of tp.soundIds) void audio.play(s, mixer.volumes[s] ?? SOUNDS.find((d) => d.id === s)?.defaultVolume ?? 0.6);
    }
  };

  const blocksValid = mode === 'STOPWATCH' || blocks.some((b) => b.type === 'STUDY');

  const begin = async () => {
    if (!blocksValid || busy) return;
    if (blocklist.length > 0) {
      const st = await guard.status();
      if (!st.ready) { setMissing(st.missing); return; }
    }
    setBusy(true);
    try {
      await startSession({ mode, subjectId, strict, blocks, templateId });
    } finally {
      setBusy(false);
    }
  };

  const rowBtn = { width: '100%', background: 'none', border: 0, textAlign: 'left' as const, cursor: 'pointer' };

  return (
    <div className="screen">
      <div className="focus-head">
        <div className="totem-line">
          <Animal id={lvl.def.id} />
          <div>
            <strong>{t.animals[lvl.def.id]}</strong> <span className="muted num">· {fmtHours(lvl.totalSeconds)}</span>
            <p className="faint num">{lvl.next ? t.focus.remaining(fmtHours(lvl.remainingSeconds!), t.animals[lvl.next.id]) : t.focus.maxLevel}</p>
          </div>
        </div>
        <LangButton />
      </div>

      <div className="split"><div className="col-main">
      <h1>{t.focus.title}</h1>
      <div style={{ marginTop: 16 }}><SubjectChips value={subjectId} onChange={setSubjectId} /></div>

      <h2>{t.focus.howToMeasure}</h2>
      <Segmented value={mode} onChange={setMode} options={[{ value: 'TIMERS', label: t.focus.timers }, { value: 'STOPWATCH', label: t.focus.stopwatch }]} />

      {mode === 'TIMERS' ? (
        <>
          <div className="chips" style={{ marginTop: 14 }}>
            {TEMPLATES.map((tp) => (
              <button key={tp.id} type="button" className="chip" aria-pressed={tp.id === templateId} onClick={() => applyTemplate(tp.id)}>{t.templates[tp.id]}</button>
            ))}
          </div>
          <BlockEditor blocks={blocks} onChange={(b) => { setBlocks(b); setTemplateId(null); }} />
        </>
      ) : (
        <p className="muted" style={{ marginTop: 12 }}>{t.focus.stopwatchInfo(presenceMinutes)}</p>
      )}

      </div><aside className="col-side">
      <h2 className="side-first">{t.focus.focusSection}</h2>
      <div className="list">
        <div className="row">
          <div className="row-main">
            <div>{t.focus.strict}</div>
            <p className="faint">{mode === 'TIMERS' ? t.focus.strictTimers : t.focus.strictStopwatch}</p>
          </div>
          <Switch checked={strict} onChange={setStrict} label={t.focus.strict} />
        </div>
        <button type="button" className="row" style={{ ...rowBtn, borderBottom: '1px solid var(--line)' }} onClick={() => go('settings')}>
          <ShieldCheck size={20} color="var(--ink-2)" />
          <div className="row-main">
            <div>{guard.kind === 'browser' ? t.focus.blockedSites : t.focus.blockedApps}</div>
            <p className="faint">{guard.kind === 'none' ? t.focus.blockingOnlyApps : blocklist.length ? blocklist.map((a) => a.label).join(', ') : t.focus.noneYet}</p>
          </div>
          <ChevronRight size={18} color="var(--ink-3)" />
        </button>
        <button type="button" className="row" style={rowBtn} onClick={() => go('sounds')}>
          <Volume2 size={20} color="var(--ink-2)" />
          <div className="row-main">
            <div>{t.focus.sound}</div>
            <p className="faint">{activeSounds.length || customOn ? [...activeSounds, ...(customOn ? [t.focus.yours(customOn)] : [])].join(', ') : t.focus.silence}</p>
          </div>
          <ChevronRight size={18} color="var(--ink-3)" />
        </button>
      </div>

      <div className="start-bar">
        <button type="button" className="btn btn-primary btn-block" disabled={!blocksValid || busy} onClick={begin}>{t.focus.start}</button>
      </div>
      </aside></div>

      {missing && <PermissionsSheet missing={missing} onClose={() => setMissing(null)} onReady={() => { setMissing(null); void begin(); }} />}
    </div>
  );
}

export function PermissionsSheet({ missing, onClose, onReady }: { missing: GuardRequirement[]; onClose: () => void; onReady: () => void }) {
  const t = useT();
  const [list, setList] = useState(missing);
  return (
    <Sheet label={t.focus.missingTitle} onClose={onClose}>
      <h2>{t.focus.missingTitle}</h2>
      <p className="muted">{t.focus.missingBody}</p>
      <div className="list" style={{ marginTop: 14 }}>
        {list.map((m) => (
          <div className="row" key={m.key}>
            <div className="row-main"><div>{m.label}</div><p className="faint">{m.detail}</p></div>
            <button type="button" className="btn" onClick={() => guard.openSetting(m.key)}>{t.focus.enable}</button>
          </div>
        ))}
      </div>
      <div className="sheet-actions">
        <button type="button" className="btn btn-primary" onClick={async () => {
          const st = await guard.status();
          if (st.ready) onReady(); else setList(st.missing);
        }}>{t.focus.doneStart}</button>
      </div>
    </Sheet>
  );
}
