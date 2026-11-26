import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, AudioLines, Lock, SkipForward, Square, Volume2, VolumeX } from 'lucide-react';
import { confirmPresence, skipBreak, startDistraction, stopFormally, tick } from '../lib/actions';
import { audio } from '../lib/audio';
import { guard } from '../lib/guard';
import { subjectName, useT } from '../lib/i18n';
import { fmtHours } from '../lib/levels';
import { blockWindows, fmtClock, live } from '../lib/session';
import { getState, useStore } from '../lib/store';
import { SOUNDS } from '../lib/sounds';
import type { BlockedApp } from '../lib/types';
import { HoldButton, Sheet, useNow } from '../ui';
import { Sounds } from './Sounds';

function Clock({ text }: { text: string }) {
  return (
    <div className="clock num" role="timer" aria-live="off">
      {[...text].map((c, i) => (c === ':' ? <span key={i} className="sep">:</span> : <span key={i} className="d">{c}</span>))}
    </div>
  );
}

function PackStrip() {
  const t = useT();
  const pack = useStore((s) => s.pack);
  if (!pack?.room?.roster) return null;
  const roster = pack.room.roster.map((id) => pack.members[id]).filter(Boolean);
  const alive = roster.filter((m) => m.state !== 'BROKE' && m.state !== 'LEFT').length;
  return (
    <div style={{ textAlign: 'center', marginTop: 18 }}>
      <p className="faint num">{t.session.packStrip(pack.code, alive, roster.length)}</p>
      <div className="pack-strip">
        {roster.map((m) => (
          <span key={m.id} className="member-state" data-s={pack.online[m.id] === false && m.state === 'RUNNING' ? 'OFFLINE' : m.state}>{m.name}</span>
        ))}
      </div>
    </div>
  );
}

export function Session() {
  const t = useT();
  const s = useStore((x) => x.active)!;
  const presenceMinutes = useStore((x) => x.settings.presenceMinutes);
  const subjects = useStore((x) => x.subjects);
  const mixer = useStore((x) => x.mixer);
  const now = useNow(250);
  const [confirmStop, setConfirmStop] = useState(false);
  const [blocked, setBlocked] = useState<BlockedApp | null>(null);
  const [muted, setMuted] = useState<Record<string, boolean>>({});
  const [showSounds, setShowSounds] = useState(false);

  useEffect(() => { tick(); }, [now]);
  // Windows: la decisión ante una app bloqueada se toma en esta ventana
  useEffect(() => guard.onBlocked((app) => {
    const known = getState().settings.blocklist.find((a) => a.id === app.id);
    setBlocked(known ?? app);
  }), []);

  const l = live(s, now, presenceMinutes);

  // Windows: aviso del sistema al cambiar de bloque (en Android los programa notify.ts)
  const blockIndex = s.mode === 'TIMERS' ? l.current?.index ?? -1 : -1;
  const prevIndex = useRef(blockIndex);
  useEffect(() => {
    if (blockIndex !== prevIndex.current && blockIndex >= 0 && !document.hasFocus()) {
      const b = s.blocks[blockIndex];
      window.totem?.notify(b.type === 'STUDY' ? t.notify.backToStudy : t.notify.breakTitle, `${Math.round(b.seconds / 60)} min`);
    }
    prevIndex.current = blockIndex;
  }, [blockIndex, s.blocks, t]);

  const subject = subjectName(subjects.find((x) => x.id === s.subjectId), t);
  const phase = s.mode === 'STOPWATCH' ? 'STUDY' : l.current?.type ?? 'STUDY';
  const wins = s.mode === 'TIMERS' ? blockWindows(s) : [];
  const next = l.current ? s.blocks[l.current.index + 1] : undefined;
  // lo que suena ahora: incluye lo que se haya activado desde el panel de sonidos en plena sesión
  const playing = Object.keys(mixer.on).filter((id) => mixer.on[id]);

  const toggleMute = (id: string) => {
    const m = !muted[id];
    setMuted({ ...muted, [id]: m });
    audio.setVolume(id, m ? 0 : mixer.volumes[id] ?? SOUNDS.find((d) => d.id === id)?.defaultVolume ?? 0.6);
  };

  return (
    <div className="session" data-phase={phase}>
      <div className="session-inner">
        <div className="session-top">
          <span className="phase-label"><i />{s.mode === 'STOPWATCH' ? t.session.stopwatch : t.block[phase]}</span>
          <span className="muted">{subject}{s.strict && <> · <Lock size={13} style={{ verticalAlign: '-2px' }} /> {t.session.strictBadge}</>}</span>
        </div>

        <div className="clock-wrap">
          <Clock text={fmtClock(s.mode === 'STOPWATCH' ? l.elapsedMs : l.remainingMs)} />
          {s.mode === 'TIMERS' && l.current && (
            <p className="clock-sub num">
              {t.session.blockOf(l.current.index + 1, s.blocks.length)}
              {next ? t.session.next(next.type === 'STUDY' ? t.block.study : t.block.break, Math.round(next.seconds / 60)) : t.session.lastBlock}
            </p>
          )}
          {s.packCode && <PackStrip />}
        </div>

        {s.mode === 'TIMERS' && (
          <div className="timeline" aria-hidden="true">
            {wins.map((w) => (
              <span key={w.index} data-type={w.type} data-current={l.current?.index === w.index}
                style={{ flex: w.end - w.start, ['--p' as string]: `${Math.min(100, Math.max(0, ((now - w.start) / (w.end - w.start)) * 100))}%` }} />
            ))}
          </div>
        )}

        <div className="session-stats" style={{ marginTop: 14 }}>
          <div><strong className="num">{fmtHours(l.effectiveMs / 1000)}</strong>{t.session.effective}</div>
          <div style={{ textAlign: 'right' }}><strong className="num">{s.distractions.length}</strong>{t.session.distractions}</div>
        </div>

        <div className="session-sounds">
            {playing.map((id) => (
              <button key={id} type="button" className="chip" aria-pressed={!muted[id]} onClick={() => toggleMute(id)}>
                {muted[id] ? <VolumeX size={15} /> : <Volume2 size={15} />}
                {t.sounds.names[id] ?? t.session.yourSound}
              </button>
            ))}
            <button type="button" className="chip" onClick={() => setShowSounds(true)}>
              <AudioLines size={15} /> {t.tabs.sounds}
            </button>
          </div>

        <div className="session-actions">
          {s.mode === 'TIMERS' && !s.strict && phase === 'BREAK' && (
            <button type="button" className="btn" onClick={skipBreak}><SkipForward size={17} /> {t.session.skipBreak}</button>
          )}
          {s.mode === 'TIMERS' && s.strict ? (
            <p className="strict-note">{t.session.strictTimersNote}</p>
          ) : s.strict ? (
            <HoldButton ms={3000} onDone={() => setConfirmStop(true)} className="btn-danger">{t.session.holdToStop}</HoldButton>
          ) : (
            <button type="button" className="btn btn-danger" onClick={() => setConfirmStop(true)}><Square size={15} /> {t.session.stop}</button>
          )}
        </div>
      </div>

      {showSounds && (
        <div className="session-sounds-panel" role="dialog" aria-modal="true" aria-label={t.tabs.sounds}>
          <div className="session-sounds-bar">
            <button type="button" className="btn btn-ghost" onClick={() => setShowSounds(false)}><ArrowLeft size={17} /> {t.common.back}</button>
            <span className="clock-mini num">{fmtClock(s.mode === 'STOPWATCH' ? l.elapsedMs : l.remainingMs)}</span>
          </div>
          <Sounds />
        </div>
      )}

      {confirmStop && (
        <Sheet label={t.session.stopTitle} onClose={() => setConfirmStop(false)}>
          <h2>{t.session.stopTitle}</h2>
          <p className="muted">{s.mode === 'STOPWATCH' ? t.session.stopStopwatch(fmtHours(l.effectiveMs / 1000)) : t.session.stopTimers}</p>
          <div className="sheet-actions">
            <button type="button" className="btn btn-primary" onClick={() => setConfirmStop(false)}>{t.session.keepStudying}</button>
            <button type="button" className="btn btn-danger" onClick={() => { setConfirmStop(false); stopFormally(); }}>{t.session.stopSave}</button>
          </div>
        </Sheet>
      )}

      {l.presenceDue && (
        <Sheet label={t.session.presenceTitle}>
          <h2>{t.session.presenceTitle}</h2>
          <p className="muted">{t.session.presenceBody}</p>
          <div className="sheet-actions">
            <button type="button" className="btn btn-primary" onClick={confirmPresence}>{t.session.imHere}</button>
          </div>
        </Sheet>
      )}

      {blocked && (
        <Sheet label={t.session.blockedTitle(blocked.label)} onClose={() => setBlocked(null)}>
          <h2>{t.session.blockedTitle(blocked.label)}</h2>
          {s.strict ? (
            <>
              <p className="muted">{t.session.blockedStrict}</p>
              <div className="sheet-actions"><button type="button" className="btn btn-primary" onClick={() => setBlocked(null)}>{t.session.backToStudy}</button></div>
            </>
          ) : (
            <>
              <p className="muted">{t.session.blockedSoft}</p>
              <div className="sheet-actions">
                <button type="button" className="btn btn-primary" onClick={() => setBlocked(null)}>{t.session.backToStudy}</button>
                <button type="button" className="btn" onClick={() => { const app = blocked; setBlocked(null); startDistraction(); void guard.allowOnce(app.id); }}>
                  {t.session.openAnyway}
                </button>
              </div>
            </>
          )}
        </Sheet>
      )}
    </div>
  );
}
