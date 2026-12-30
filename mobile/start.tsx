import { useState, useEffect } from 'react';
import { baseline } from '../core/history';
import { programs, runningPlan, type Plan } from '../core/running';
import { events, type Activity } from '../core/index';
import { add, clock, dateLabel, days, distance, scale, total, unit } from './model';
import { Row, CTA, Switch } from './widgets';
import './start.css';

type Mode = keyof typeof programs;
type Props = {
  today: string;
  rows: Activity[];
  mi: boolean;
  units: (value: boolean) => void;
  connect: () => void;
};
export function Welcome({
  start,
  run,
  skip,
  connect,
  mi,
  units,
  rows,
  today,
}: Props & { start: () => void; run: () => void; skip: () => void }) {
  const h = baseline(rows, today);
  return (
    <div className="screen-body">
      <div className="welcome">
        <div className="line">
          <strong className="wordmark">
            <i />
            AeroStride
          </strong>
          <Switch items={['km', 'mi']} value={unit(mi)} change={(u) => units(u === 'mi')} />
        </div>
        <svg viewBox="0 0 390 238" aria-hidden className="track-art">
          {Array.from({ length: 12 }, (_, i) => (
            <path
              key={i}
              d={
                'M -40 ' +
                (100 + i * 16) +
                ' H 90 Q ' +
                (157 + i * 8) +
                ' ' +
                (100 + i * 16) +
                ' ' +
                (197 + i * 10) +
                ' ' +
                (43 + i * 12) +
                ' L ' +
                (277 + i * 14) +
                ' -70'
              }
              fill="none"
              stroke={i === 4 ? '#3475ff' : i === 5 ? '#f14333' : i === 3 ? '#e3e3e8' : '#303035'}
              strokeWidth={i === 5 ? 12 : i === 4 ? 4 : 1.25}
            />
          ))}
          <path d="M43 85V222" stroke="#8d8d96" strokeDasharray="2 4" />
          <circle cx="43" cy="180" r="5" fill="white" />
        </svg>
        <div>
          <div className="eyebrow mono">RUNNING / AEROSTRIDE</div>
          <h1>
            How do you want
            <br />
            to start?
          </h1>
        </div>
        <div className="start-actions">
          <CTA text="Build a plan" onClick={start} />
          <button className="secondary" onClick={run}>
            Just run <span>→</span>
          </button>
          <Row
            title={rows.length ? 'Review training history' : 'Sign in or import runs'}
            sub={
              rows.length
                ? h.count + ' recent running days · ' + distance(h.weekly, mi) + '/week'
                : 'Aero account · Intervals.icu · TCX'
            }
            onClick={connect}
          />
        </div>
        <button className="skip" onClick={skip}>
          Explore without a plan
        </button>
      </div>
    </div>
  );
}

const habits = [
  ['I mix running and walking', 0, 3, 1],
  ['I run once or twice a week', 6000, 2, 2],
  ['I run 3–4 days a week', 18000, 3, 2],
  ['I run 5 or more days a week', 32000, 5, 3],
] as const;
const blurbs = {
  start: 'Short jogs with walk breaks',
  return: 'Ease back in after a break',
  fitness: 'Keep a regular running routine',
  base: 'Build up to longer runs',
  race: 'One mile to marathon',
};
export function QuickPlan({
  today,
  rows,
  mi,
  units,
  connect,
  save,
  advanced,
  cancel,
}: Props & { save: (p: Plan) => void; advanced: (p: Plan) => void; cancel: () => void }) {
  const [mode, choose] = useState<Mode>(),
    [metres, race] = useState<number>(),
    [draft, review] = useState<Plan>();
  const h = baseline(rows, today);
  const [msg, error] = useState('');
  const [custom, setCustom] = useState('');
  const [manual, ask] = useState(false);
  const useHistory = h.sufficient && !manual;
  function prep(m: Mode, distance?: number, habit?: (typeof habits)[number]) {
    const fresh = m === 'start' || m === 'return';
    const count = fresh ? 3 : (habit?.[2] ?? Math.min(6, h.days));
    const experience = fresh ? 1 : (habit?.[3] ?? (h.count >= 8 ? 3 : 2));
    const reported = fresh ? 0 : (habit?.[1] ?? h.weekly);
    const weeks = distance && distance >= 30000 ? 18 : distance && distance >= 14000 ? 12 : 8;
    review({
      mode: m,
      metres: distance ?? 5000,
      reported,
      experience,
      days: count,
      seconds: 0,
      weeks,
      event: add(today, weeks * 7),
      caps: [60, 60, 60, 60, 60, 75, 90],
      long: [6],
      limit: Math.max(reported, 10000),
      cleared: true,
      structured: false,
      fromHistory: !fresh && !habit,
    });
  }
  useEffect(() => {
    if (!draft && mode && useHistory && (mode !== 'race' || metres)) prep(mode, metres);
  }, [rows]);
  function next(m: Mode, distance?: number) {
    choose(m);
    race(distance);
    if (m === 'race' && !distance) return;
    if (useHistory || m === 'start' || m === 'return') prep(m, distance);
  }
  function back() {
    error('');
    if (draft) {
      review(undefined);
      if (manual || (!useHistory && mode !== 'start' && mode !== 'return')) return;
    }
    if (metres) race(undefined);
    else if (mode) choose(undefined);
    else cancel();
  }
  useEffect(() => {
    document.querySelector('.quick')?.closest('.screen-body')?.scrollTo(0, 0);
  }, [mode, metres, !!draft]);
  const step = !mode
    ? 'Goal'
    : mode === 'race' && !metres
      ? 'Distance'
      : draft
        ? 'Review'
        : 'Recent running';
  const plan = draft && runningPlan(today, draft, rows);
  const first = plan?.days.find((d) => d.primary);
  return (
    <section key={step} className="quick">
      <div className="line">
        <button className="link" onClick={back}>
          ← Back
        </button>
        <span className="mono eyebrow">{step}</span>
      </div>
      {!mode ? (
        <>
          <h1>What’s your goal?</h1>
          {(['race', 'fitness', 'base', 'start', 'return'] as const).map((m) => (
            <Row key={m} title={programs[m]} sub={blurbs[m]} onClick={() => next(m)} />
          ))}
          <Row
            title={h.sufficient ? 'Use recent runs' : 'Import training history'}
            sub={
              h.sufficient
                ? distance(h.weekly, mi) + ' per week · ' + h.count + ' days in 4 weeks'
                : 'Skip the questions your runs can answer'
            }
            onClick={connect}
          />
        </>
      ) : mode === 'race' && !metres ? (
        <>
          <h1>Which distance?</h1>
          {Object.values(events).map((m, i) => (
            <Row
              key={m}
              title={['1 mile', '3K', '5K', '10K', '10 miles', 'Half marathon', 'Marathon'][i]}
              onClick={() => next(mode, m)}
            />
          ))}
          <details>
            <summary>Custom distance</summary>
            <div className="line">
              <label>
                Distance ({unit(mi)})
                <input
                  type="number"
                  step="any"
                  value={custom}
                  onChange={(e) => setCustom(e.target.value)}
                />
              </label>
              <button
                className="link"
                disabled={
                  !(+custom * scale(mi) >= events.mile && +custom * scale(mi) <= events.marathon)
                }
                onClick={() => next(mode, +custom * scale(mi))}
              >
                Continue →
              </button>
            </div>
            <p>One mile to marathon</p>
          </details>
        </>
      ) : !draft ? (
        <>
          <h1>How often do you run?</h1>
          <p>Think about the last four weeks.</p>
          {habits.map((a) => (
            <Row key={a[0]} title={a[0]} onClick={() => prep(mode, metres, a)} />
          ))}
          <Row title="Import my runs" sub="Intervals.icu or training files" onClick={connect} />
        </>
      ) : (
        <>
          <h1>{mode === 'race' ? distance(draft.metres, mi) + ' race plan' : programs[mode]}</h1>
          <div className="line">
            Units
            <Switch items={['km', 'mi']} value={unit(mi)} change={(v) => units(v === 'mi')} />
          </div>
          <div className="line">
            <b>{draft.weeks} weeks</b>
            <span>
              {mode === 'race' ? 'Race' : 'Finish'} ·{' '}
              {dateLabel(mode === 'race' ? draft.event : add(draft.event, -1))}
            </span>
          </div>
          <div className="line">
            <label>
              Runs per week
              <select
                className="plan-select"
                value={draft.days}
                onChange={(e) => review({ ...draft, days: +e.target.value })}
              >
                {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <label>
              Long day
              <select
                aria-label="Long day"
                className="plan-select"
                value={draft.long[0]}
                onChange={(e) => review({ ...draft, long: [+e.target.value] })}
              >
                {days.map((d, i) => (
                  <option key={d} value={i}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div>
            <div className="line">
              <label>
                Weekly limit ({unit(mi)})
                <input
                  type="number"
                  key={unit(mi)}
                  min="1"
                  step="any"
                  defaultValue={+(draft.limit / scale(mi)).toFixed(2)}
                  onChange={(e) => {
                    const n = +e.target.value;
                    const limit = Math.round(n * scale(mi));
                    error('');
                    review({ ...draft, limit: Number.isSafeInteger(limit) && limit>0 ? limit : 0 });
                  }}
                />
              </label>
            </div>
            <p>
              {draft.fromHistory
                ? 'From recent runs'
                : draft.reported
                  ? 'Starting estimate'
                  : 'Run and walk'}
              {draft.reported ? ' · ' + distance(draft.reported, mi) + '/week' : ''} · All days
              available
            </p>
          </div>
          {draft.experience > 1 && mode === 'race' && (
            <label>
              I already do faster workouts
              <input
                type="checkbox"
                checked={!!draft.structured}
                onChange={(e) => review({ ...draft, structured: e.target.checked })}
              />
            </label>
          )}
          <div className="first-run">
            <span className="eyebrow mono">FIRST SESSION</span>
            <h2>{first?.primary?.card.title ?? 'Review your availability'}</h2>
            {first?.primary && (
              <p>
                {dateLabel(first.day)} · {total(first.primary.card, mi)}
              </p>
            )}
            <p>{plan?.warning || 'Your plan adapts to the runs you complete.'}</p>
          </div>
          {draft.days! > 3 && plan?.provisional && (
            <p>Start with up to three easy outings while we learn your routine.</p>
          )}
          {draft.fromHistory && (
            <button
              className="link"
              onClick={() => {
                ask(true);
                review(undefined);
              }}
            >
              My training has changed
            </button>
          )}
          <button className="link" onClick={() => advanced(draft)}>
            Plan details · {mode === 'race' ? 'race date, pace, ' : ''}days & limits →
          </button>
          {msg && <p role="alert">{msg}</p>}
          <CTA
            text="Start my plan"
            onClick={() => {
              if (!first || !draft.limit)
                return error('Adjust your limits so at least one run fits.');
              save(draft);
            }}
          />
        </>
      )}
    </section>
  );
}
export function Fitness({
  rows,
  today,
  plan,
  mi,
}: {
  rows: Activity[];
  today: string;
  plan: Plan;
  mi: boolean;
}) {
  const h = baseline(rows, today);
  if (!plan.seconds && !h.pace) return null;
  const target = (plan.seconds * 1000) / plan.metres;
  const pace = (sec: number) => clock((sec * scale(mi)) / 1000) + ' /' + unit(mi);
  return (
    <div className="panel stack">
      {target > 0 && <b>Goal pace · {pace(target)}</b>}
      {h.pace && <p>Recent typical pace · {pace(h.pace)} from recorded runs</p>}
      {target > 0 && (
        <p>
          {h.longest < plan.metres * 0.6 ? 'Limited distance history for this goal. ' : ''}
          {!h.sufficient
            ? 'More runs needed to review the time goal.'
            : target < h.pace!
              ? 'Goal is faster than recent typical pace. A comparable race result would help assess it.'
              : 'Pace is within your recent range. Race readiness is still unverified.'}
        </p>
      )}
    </div>
  );
}
