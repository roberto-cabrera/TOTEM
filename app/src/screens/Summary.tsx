import { dismissSummary } from '../lib/actions';
import { subjectName, useT } from '../lib/i18n';
import { fmtHours, levelFor, progressSeconds } from '../lib/levels';
import { setState, useStore } from '../lib/store';
import { Animal } from '../ui';

export function Summary() {
  const t = useT();
  const id = useStore((s) => s.summaryId);
  const sessions = useStore((s) => s.sessions);
  const subjects = useStore((s) => s.subjects);
  const celebrated = useStore((s) => s.celebratedLevel);
  const lvl = levelFor(progressSeconds(sessions));

  if (lvl.def.level > celebrated) {
    return (
      <div className="session"><div className="session-inner">
        <div className="clock-wrap levelup" style={{ textAlign: 'center' }}>
          <Animal id={lvl.def.id} className="animal" title={t.animals[lvl.def.id]} />
          <p className="muted">{t.summary.newTotem}</p>
          <h1 style={{ fontSize: 44 }}>{t.animals[lvl.def.id]}</h1>
          <p className="muted num">
            {t.summary.validated(fmtHours(lvl.totalSeconds))}
            {lvl.next ? t.summary.nextAt(t.animals[lvl.next.id], lvl.next.minHours) : t.summary.top}
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setState((x) => ({ ...x, celebratedLevel: lvl.def.level }))}>{t.common.continue}</button>
      </div></div>
    );
  }

  const back = t.common.back;

  if (id === 'discarded') {
    return (
      <div className="session"><div className="session-inner">
        <div className="clock-wrap" style={{ textAlign: 'center' }}>
          <h1>{t.summary.tooShort}</h1>
          <p className="muted">{t.summary.tooShortBody}</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={dismissSummary}>{back}</button>
      </div></div>
    );
  }

  const r = sessions.find((x) => x.id === id);
  if (!r) return null;
  const studyBlocks = r.blocks?.filter((b) => b.type === 'STUDY') ?? [];

  return (
    <div className="session"><div className="session-inner" style={{ overflowY: 'auto' }}>
      <div className="summary">
        <p className="muted">{subjectName(subjects.find((x) => x.id === r.subjectId), t)}</p>
        <h1>{t.summary[r.status]}</h1>
        <div className="big num">{fmtHours(r.effectiveSeconds)}</div>
        <p className="muted">{r.status === 'INVALIDATED' ? (r.invalidReason ? t.violations[r.invalidReason] : '') + t.summary.notCount : t.session.effective}</p>
        <dl>
          <dt>{t.summary.mode}</dt><dd>{r.mode === 'STOPWATCH' ? t.focus.stopwatch : t.focus.timers}{r.strict ? ` · ${t.session.strictBadge}` : ''}</dd>
          {studyBlocks.length > 0 && <><dt>{t.summary.completedBlocks}</dt><dd className="num">{t.summary.of(studyBlocks.filter((b) => b.completed).length, studyBlocks.length)}</dd></>}
          <dt>{t.summary.distractions}</dt><dd className="num">{r.distractionCount}{r.distractionSeconds > 0 ? ` · −${fmtHours(r.distractionSeconds)}` : ''}</dd>
          {r.packCode && (
            <><dt>{t.summary.packBonus}</dt><dd className="num">
              {r.packVerdict === 'PENDING' ? t.summary.packPending
                : r.packVerdict === 'SURVIVED' ? t.summary.packSurvived(fmtHours(r.bonusSeconds ?? 0)) + (r.bonusCapped ? t.summary.capped : '')
                  : t.summary.packBroken}
            </dd></>
          )}
          <dt>{t.summary.yourTotem}</dt><dd>{t.animals[lvl.def.id]}{lvl.next ? `, ${t.summary.toGo(fmtHours(lvl.remainingSeconds!))}` : ''}</dd>
        </dl>
      </div>
      <div style={{ flex: 1 }} />
      <button type="button" className="btn btn-primary" onClick={dismissSummary}>{back}</button>
    </div></div>
  );
}
