import { useState } from 'react';
import { Users } from 'lucide-react';
import { subjectName, useT } from '../lib/i18n';
import { fmtHours } from '../lib/levels';
import { useStore } from '../lib/store';
import { Segmented } from '../ui';

type Range = 'week' | 'month' | 'all';

function since(range: Range): number {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  if (range === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // desde el lunes
  else if (range === 'month') d.setDate(1);
  else return 0;
  return d.getTime();
}

function streak(days: Set<string>): number {
  let n = 0;
  const d = new Date();
  if (!days.has(d.toDateString())) d.setDate(d.getDate() - 1); // hoy aún puede llegar
  while (days.has(d.toDateString())) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

export function Stats() {
  const t = useT();
  const sessions = useStore((s) => s.sessions);
  const subjects = useStore((s) => s.subjects);
  const [range, setRange] = useState<Range>('week');

  const from = since(range);
  const inRange = sessions.filter((s) => s.startedAt >= from);
  const valid = inRange.filter((s) => s.status !== 'INVALIDATED');
  const total = valid.reduce((a, s) => a + s.effectiveSeconds, 0);
  const bySubject = new Map<string, number>();
  valid.forEach((s) => bySubject.set(s.subjectId, (bySubject.get(s.subjectId) ?? 0) + s.effectiveSeconds));
  const rows = [...bySubject.entries()].sort((a, b) => b[1] - a[1]);
  const max = rows[0]?.[1] ?? 1;
  const days = new Set(sessions.filter((s) => s.status !== 'INVALIDATED').map((s) => new Date(s.startedAt).toDateString()));
  const invalid = inRange.length - valid.length;
  const distractions = valid.reduce((a, s) => a + s.distractionCount, 0);
  const name = (id: string) => subjectName(subjects.find((x) => x.id === id), t);

  return (
    <div className="screen">
      <h1>{t.stats.title}</h1>
      <div className="split"><div className="col-main">
      <div style={{ marginTop: 16 }}>
        <Segmented<Range> value={range} onChange={setRange} options={[{ value: 'week', label: t.stats.week }, { value: 'month', label: t.stats.month }, { value: 'all', label: t.stats.all }]} />
      </div>

      <p className="totem-hours num" style={{ marginTop: 22 }}>{fmtHours(total)}</p>
      <p className="muted num">
        {t.stats.validSessions(valid.length)}
        {invalid > 0 && t.stats.invalidated(invalid)}
        {distractions > 0 && t.stats.distractions(distractions)}
        {t.stats.streak(streak(days))}
      </p>

      <h2>{t.stats.bySubject}</h2>
      {rows.length === 0 ? <p className="empty">{t.stats.emptyPeriod}</p> : rows.map(([id, secs]) => (
        <div className="stat-row" key={id}>
          <div className="stat-head"><span>{name(id)}</span><span className="num muted">{fmtHours(secs)}</span></div>
          <div className="stat-bar"><i style={{ width: `${(secs / max) * 100}%` }} /></div>
        </div>
      ))}

      </div><aside className="col-side">
      <h2 className="side-first">{t.stats.history}</h2>
      {inRange.length === 0 ? <p className="empty">{t.stats.emptyHistory}</p> : (
        <div className="list">
          {inRange.slice(0, 40).map((s) => (
            <div className="row" key={s.id}>
              <div className="row-main">
                <div>{name(s.subjectId)} {s.packCode && <Users size={14} aria-label={t.stats.pack} style={{ verticalAlign: '-2px', color: 'var(--ink-3)' }} />}</div>
                <p className="faint num">{new Date(s.startedAt).toLocaleString(t.locale, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div className="num">{fmtHours(s.effectiveSeconds)}</div>
                <span className="status" data-s={s.status}>{t.stats.status[s.status]}</span>
              </div>
            </div>
          ))}
        </div>
      )}
      </aside></div>
    </div>
  );
}
