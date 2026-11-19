import { useT } from '../lib/i18n';
import { bonusSeconds, fmtHours, levelFor, LEVELS, progressSeconds } from '../lib/levels';
import { useStore } from '../lib/store';
import { Animal } from '../ui';

export function Totem() {
  const t = useT();
  const sessions = useStore((s) => s.sessions);
  const lvl = levelFor(progressSeconds(sessions));
  const bonus = bonusSeconds(sessions);

  return (
    <div className="screen">
      <div className="split"><div className="col-main">
      <div className="totem-hero">
        <Animal id={lvl.def.id} className="animal" title={t.animals[lvl.def.id]} />
        <p className="muted">{t.totem.levelOf(lvl.def.level, LEVELS.length)}</p>
        <h1>{t.animals[lvl.def.id]}</h1>
        <p className="totem-hours num">{fmtHours(lvl.totalSeconds)}</p>
        <p className="muted">{t.totem.validated}</p>
        <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(lvl.progress * 100)}>
          <i style={{ width: `${lvl.progress * 100}%` }} />
        </div>
        <p className="num">
          {lvl.next
            ? <>{t.totem.remainingPre} <strong>{fmtHours(lvl.remainingSeconds!)}</strong>{t.totem.remainingPost(t.animals[lvl.next.id])}</>
            : t.totem.maxReached}
        </p>
        {bonus > 0 && <p className="faint num" style={{ marginTop: 6 }}>{t.totem.includesBonus(fmtHours(bonus))}</p>}
      </div>

      <p className="notice" style={{ marginTop: 22 }}>{t.totem.guestNote}</p>

      </div><aside className="col-side">
      <h2 className="side-first">{t.totem.ladder}</h2>
      <div className="list ladder">
        {LEVELS.map((d) => {
          const state = d.level < lvl.def.level ? 'done' : d.level === lvl.def.level ? 'current' : 'locked';
          const next = LEVELS[d.level];
          return (
            <div className="row" key={d.id} data-state={state}>
              <Animal id={d.id} />
              <div className="row-main">
                <div>{t.animals[d.id]}</div>
                <p className="faint num">{next ? t.totem.range(d.minHours, next.minHours) : t.totem.from(d.minHours)}</p>
              </div>
              {state === 'current' && <span className="badge">{t.totem.now}</span>}
              {state === 'done' && <span className="badge">{t.totem.passed}</span>}
            </div>
          );
        })}
      </div>
      </aside></div>
    </div>
  );
}
