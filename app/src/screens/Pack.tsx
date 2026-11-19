import { useState } from 'react';
import { Copy, LogOut, Share2, Users } from 'lucide-react';
import { useT } from '../lib/i18n';
import { fmtHours } from '../lib/levels';
import { createRoom, hostStart, joinRoom, leaveRoom, setPackSubject, setReady, verdictOf, type PackError } from '../lib/pack';
import { guard, type GuardRequirement } from '../lib/guard';
import { studySeconds, totalSeconds } from '../lib/session';
import { POMODORO_TEMPLATE, setState, TEMPLATES, useStore } from '../lib/store';
import type { Block, PackMember, PackState } from '../lib/types';
import { BlockEditor, PermissionsSheet, SubjectChips } from './Focus';
import { useNow } from '../ui';

const ERR_KEY: Record<PackError, 'errNotFound' | 'errStarted' | 'errFull' | 'errClosed' | 'errNetwork'> = {
  notFound: 'errNotFound', started: 'errStarted', full: 'errFull', closed: 'errClosed', network: 'errNetwork',
};

export function Pack() {
  const t = useT();
  const pack = useStore((s) => s.pack);
  const active = useStore((s) => s.active);
  if (!pack) return <PackHome />;
  if (!pack.room) return <div className="screen"><h1>{t.pack.title}</h1><p className="muted" style={{ marginTop: 16 }}>{t.pack.connecting}</p></div>;
  if (pack.room.status === 'RUNNING' && !active && !pack.sessionId) return <Countdown pack={pack} />;
  if (pack.room.status === 'RUNNING' || pack.sessionId) return <Verdict pack={pack} />;
  return <Lobby pack={pack} />;
}

function PackHome() {
  const t = useT();
  const name = useStore((s) => s.settings.packName);
  const lastSubject = useStore((s) => s.settings.last.subjectId);
  const [blocks, setBlocks] = useState<Block[]>(POMODORO_TEMPLATE.blocks);
  const [templateId, setTemplateId] = useState<string | null>(POMODORO_TEMPLATE.id);
  const [subjectId, setSubjectId] = useState(lastSubject);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'create' | 'join' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const setName = (v: string) => setState((x) => ({ ...x, settings: { ...x.settings, packName: v.slice(0, 24) } }));

  const run = async (kind: 'create' | 'join') => {
    setError(null);
    if (!name.trim()) { setError(t.pack.needName); return; }
    setBusy(kind);
    const err = kind === 'create' ? await createRoom(blocks, subjectId) : await joinRoom(code, subjectId);
    setBusy(null);
    if (err) setError(t.pack[ERR_KEY[err]]);
  };

  return (
    <div className="screen">
      <h1>{t.pack.title}</h1>
      <div className="split"><div className="col-main">
      <p className="muted" style={{ marginTop: 12 }}>{t.pack.intro}</p>
      <p className="faint" style={{ marginTop: 8 }}>{t.pack.rules}</p>

      <h2>{t.pack.yourName}</h2>
      <input className="field" value={name} placeholder={t.pack.namePlaceholder} maxLength={24} onChange={(e) => setName(e.target.value)} />
      <p className="faint" style={{ marginTop: 6 }}>{t.pack.privacy}</p>

      <h2>{t.pack.yourSubject}</h2>
      <SubjectChips value={subjectId} onChange={setSubjectId} />

      <h2>{t.pack.join}</h2>
      <div style={{ display: 'flex', gap: 8 }}>
        <input className="field code-input" value={code} placeholder={t.pack.codePlaceholder} maxLength={6} autoCapitalize="characters"
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
          onKeyDown={(e) => e.key === 'Enter' && code.length === 6 && void run('join')} />
        <button type="button" className="btn" disabled={code.length !== 6 || !!busy} onClick={() => run('join')}>
          {busy === 'join' ? t.pack.connecting : t.pack.joinBtn}
        </button>
      </div>

      </div><aside className="col-side">
      <h2 className="side-first">{t.pack.create}</h2>
      <p className="faint" style={{ marginBottom: 10 }}>{t.pack.createHint}</p>
      <div className="chips">
        {TEMPLATES.map((tp) => (
          <button key={tp.id} type="button" className="chip" aria-pressed={tp.id === templateId} onClick={() => { setTemplateId(tp.id); setBlocks(tp.blocks); }}>{t.templates[tp.id]}</button>
        ))}
      </div>
      <BlockEditor blocks={blocks} onChange={(b) => { setBlocks(b); setTemplateId(null); }} />

      {error && <p className="error" role="alert">{error}</p>}

      <div className="start-bar">
        <button type="button" className="btn btn-primary btn-block" disabled={!!busy || !blocks.some((b) => b.type === 'STUDY')} onClick={() => run('create')}>
          <Users size={19} /> {busy === 'create' ? t.pack.connecting : t.pack.create}
        </button>
      </div>
      </aside></div>
    </div>
  );
}

function memberList(pack: PackState): PackMember[] {
  return Object.values(pack.members)
    .filter((m) => m.state !== 'LEFT' || pack.room?.roster?.includes(m.id))
    .sort((a, b) => Number(b.id === pack.room?.hostId) - Number(a.id === pack.room?.hostId) || a.ts - b.ts);
}

function MemberRow({ m, pack }: { m: PackMember; pack: PackState }) {
  const t = useT();
  const myId = useStore((s) => s.settings.localId);
  const offline = pack.online[m.id] === false && m.state !== 'FINISHED' && m.state !== 'BROKE' && m.state !== 'LEFT';
  const tags = [m.id === pack.room?.hostId && t.pack.host, m.id === myId && t.pack.you].filter(Boolean).join(' · ');
  return (
    <div className="row">
      <span className="member-avatar" aria-hidden="true">{m.name.slice(0, 1).toUpperCase()}</span>
      <div className="row-main">
        <div>{m.name}</div>
        {tags && <p className="faint">{tags}</p>}
      </div>
      <span className="member-state" data-s={offline ? 'OFFLINE' : m.state}>{t.pack.state[offline ? 'OFFLINE' : m.state]}</span>
    </div>
  );
}

function Lobby({ pack }: { pack: PackState }) {
  const t = useT();
  const myId = useStore((s) => s.settings.localId);
  const blocklist = useStore((s) => s.settings.blocklist);
  const [copied, setCopied] = useState(false);
  const [missing, setMissing] = useState<GuardRequirement[] | null>(null);
  const room = pack.room!;
  const members = memberList(pack).filter((m) => m.state !== 'LEFT');
  const mine = pack.members[myId];
  const isReady = mine?.state === 'READY';
  const allReady = members.length >= 2 && members.every((m) => m.state === 'READY');

  const canShare = typeof navigator !== 'undefined' && 'share' in navigator;
  const share = async () => {
    const text = t.pack.shareText(pack.code);
    try {
      if (canShare) { await navigator.share({ text }); return; }
    } catch { /* cancelado */ }
    try { await navigator.clipboard.writeText(pack.code); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* sin portapapeles */ }
  };

  const toggleReady = async () => {
    if (!isReady && blocklist.length > 0) {
      const st = await guard.status();
      if (!st.ready) { setMissing(st.missing); return; }
    }
    setReady(!isReady);
  };

  return (
    <div className="screen">
      <h1>{t.pack.title}</h1>
      <div className="split"><div className="col-main">
      <p className="muted" style={{ marginTop: 18 }}>{t.pack.code}</p>
      <div className="pack-code" aria-label={pack.code.split('').join(' ')}>{pack.code}</div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="btn" onClick={share}>{canShare ? <Share2 size={17} /> : <Copy size={17} />} {copied ? t.pack.copied : canShare ? t.pack.share : t.pack.copy}</button>
      </div>
      <p className="muted num" style={{ marginTop: 16 }}>{t.pack.plan(fmtHours(studySeconds(room.blocks)), fmtHours(totalSeconds(room.blocks)))}</p>

      <h2>{t.pack.members(members.length)}</h2>
      <div className="list">{members.map((m) => <MemberRow key={m.id} m={m} pack={pack} />)}</div>

      </div><aside className="col-side">
      <h2 className="side-first">{t.pack.yourSubject}</h2>
      <SubjectChips value={pack.subjectId} onChange={setPackSubject} />

      <p className="faint" style={{ marginTop: 22 }}>{pack.role === 'host' ? t.pack.waitAll : t.pack.waitHost}</p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 14 }}>
        {pack.role === 'host' && isReady ? (
          <button type="button" className="btn btn-primary btn-block" disabled={!allReady} onClick={hostStart}>{t.pack.startPack}</button>
        ) : (
          <button type="button" className={`btn btn-block ${isReady ? '' : 'btn-primary'}`} onClick={toggleReady}>{isReady ? t.pack.notReady : t.pack.ready}</button>
        )}
        {pack.role === 'host' && isReady && <button type="button" className="btn btn-ghost" onClick={() => setReady(false)}>{t.pack.notReady}</button>}
        <button type="button" className="btn btn-ghost" onClick={leaveRoom}><LogOut size={16} /> {t.pack.leave}</button>
      </div>
      </aside></div>

      {missing && <PermissionsSheet missing={missing} onClose={() => setMissing(null)} onReady={() => { setMissing(null); setReady(true); }} />}
    </div>
  );
}

function Countdown({ pack }: { pack: PackState }) {
  const t = useT();
  const myId = useStore((s) => s.settings.localId);
  const now = useNow(200);
  if (!pack.room?.roster?.includes(myId)) {
    return (
      <div className="screen">
        <h1>{t.pack.title}</h1>
        <p className="muted" style={{ marginTop: 16 }}>{t.pack.missed}</p>
        <button type="button" className="btn btn-block" style={{ marginTop: 22 }} onClick={leaveRoom}><LogOut size={16} /> {t.pack.leave}</button>
      </div>
    );
  }
  const secs = Math.max(0, Math.ceil(((pack.localStart ?? now) - now) / 1000));
  return (
    <div className="screen" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', textAlign: 'center' }}>
      <p className="muted">{t.pack.startsIn(secs)}</p>
      <div className="countdown num" aria-live="polite">{secs}</div>
      <p className="muted" style={{ maxWidth: 320, marginTop: 18 }}>{t.pack.getReady}</p>
    </div>
  );
}

function Verdict({ pack }: { pack: PackState }) {
  const t = useT();
  const sessions = useStore((s) => s.sessions);
  const rec = sessions.find((s) => s.id === pack.sessionId);
  const { brokenBy } = verdictOf(pack);
  const v = pack.verdict;
  const roster = (pack.room?.roster ?? []).map((id) => pack.members[id]).filter(Boolean) as PackMember[];
  return (
    <div className="screen">
      <h1>{t.pack.title} {pack.code}</h1>
      <div className="verdict" data-v={v ?? 'PENDING'}>
        <h2>{v === 'SURVIVED' ? t.pack.verdictSurvived : v === 'BROKEN' ? t.pack.verdictBroken : t.pack.verdictPending}</h2>
        {v === 'SURVIVED' && rec && <p className="muted">{t.pack.verdictSurvivedBody(fmtHours(rec.bonusSeconds ?? 0))}</p>}
        {v === 'SURVIVED' && rec?.bonusCapped && <p className="faint" style={{ marginTop: 6 }}>{t.pack.capNote}</p>}
        {v === 'BROKEN' && <p className="muted">{t.pack.verdictBrokenBody(brokenBy)}</p>}
        {rec && <p className="faint num" style={{ marginTop: 10 }}>{t.pack.yourResult(fmtHours(rec.effectiveSeconds))}</p>}
      </div>
      <h2>{t.pack.members(roster.length)}</h2>
      <div className="list">{roster.map((m) => <MemberRow key={m.id} m={m} pack={pack} />)}</div>
      <button type="button" className="btn btn-block" style={{ marginTop: 22 }} onClick={leaveRoom}><LogOut size={16} /> {t.pack.leave}</button>
    </div>
  );
}
