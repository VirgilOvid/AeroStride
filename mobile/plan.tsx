import { useState } from 'react';
import { programs, runningPlan } from '../core/running';
import { events, epoch, calendar, Activity } from '../core/index';
import {
  Plan,
  levels,
  days,
  distance,
  clock,
  scale,
  unit,
  add,
  dateLabel,
  validatePlan,
} from './model';
import { Switch, CTA, Row } from './widgets';
export function Wizard({
  plan,
  today,
  rows,
  mi,
  units,
  save,
}: {
  plan: Plan;
  today: string;
  rows: Activity[];
  mi: boolean;
  units: (x: boolean) => void;
  save: (p: Plan) => void;
}) {
  const [step, go] = useState(1),
    [p, set] = useState(plan),
    [err, error] = useState(''),
    [byDate, mode] = useState(false);
  const [custom, setCustom] = useState(!Object.values<number>(events).includes(p.metres));
  const [target, kind] = useState(p.seconds ? 'Finish' : 'Complete');
  const patch = (fields: Partial<Plan>) => {
    error('');
    set({ ...p, ...fields });
  };
  const caps = (i: number, n: number) =>
    patch({
      caps: p.caps.map((x, j) => (i === j ? n : x)),
      long: n ? p.long : p.long.filter((d) => i !== d),
    });
  const race = !p.mode || p.mode === 'race';
  const event =
    p.event && Number.isInteger(p.weeks) && p.weeks >= 4 && p.weeks <= 30
      ? calendar(p.event, p.weeks)
      : null;
  const [info, review] = useState<ReturnType<typeof validatePlan>>();
  const [speed, speedText] = useState('');
  const factor = scale(mi);
  const [summary, setSummary] = useState('');
  const next = () => {
    try {
      const existing = p.event === plan.event && p.weeks === plan.weeks && p.event > today;
      if (!event || (!existing && event.start < today))
        throw Error('Choose 4–30 full weeks before your event.');
      let draft = p;
      if (step === 1) {
        const seconds =
          target === 'Complete'
            ? 0
            : target === 'Speed'
              ? Math.round((p.metres * 3600) / (factor * Number(speed)))
              : p.seconds;
        if (
          (target !== 'Complete' && (!Number.isFinite(seconds) || seconds <= 0)) ||
          !(p.metres >= events.mile && p.metres <= 42195)
        )
          throw Error('Check goal distance and target.');
        draft = { ...p, seconds };
        set(draft);
      }
      if (step === 2 && (!p.limit || p.reported < 0 || !Number.isFinite(p.reported)))
        throw Error('Enter your weekly limit and recent volume.');
      if (step === 3) {
        const result = runningPlan(today, draft, rows);
        setSummary(
          result.warning ||
            result.title +
              ' focus · Up to ' +
              (draft.days ?? 4) +
              ' outings per week. Calendar suggestions adjust to completed runs. Future weeks are provisional.',
        );
      }
      if (step >= 3)
        review(
          validatePlan(
            draft,
            existing ? event.start : today,
            rows.filter((r) => !r.unknownMs && !r.estimatedMm),
            today,
          ),
        );
      if (step === 4) {
        save(draft);
        return;
      }
      error('');
      document.querySelector('.screen-body')?.scrollTo(0, 0);
      go(step + 1);
    } catch (e) {
      error(e instanceof Error ? e.message : 'Check entries');
    }
  };
  return (
    <>
      <div className="panel">
        <div className="line">
          <b>Step {step} of 4</b>
          {step > 1 && (
            <button
              className="link"
              onClick={() => {
                error('');
                go(step - 1);
              }}
            >
              ← Back
            </button>
          )}
        </div>
        <div className="plan-step-bar">
          {[1, 2, 3, 4].map((i) => (
            <div className={'plan-seg ' + (i <= step ? 'active' : '')} key={i} />
          ))}
        </div>
      </div>
      {step === 1 && (
        <div className="panel stack">
          <h2>{race ? 'Race goal' : programs[p.mode!]}</h2>
          <div className="line">
            Display units
            <Switch
              items={['km', 'mi']}
              value={unit(mi)}
              change={(u) => {
                units(u === 'mi');
                speedText('');
              }}
            />
          </div>
          {race && (
            <>
              <label>
                Event
                <select
                  className="plan-select"
                  value={custom ? 'custom' : p.metres}
                  onChange={(e) => {
                    setCustom(e.target.value === 'custom');
                    if (e.target.value !== 'custom') patch({ metres: +e.target.value });
                  }}
                >
                  {Object.values(events).map((m, i) => (
                    <option key={m} value={m}>
                      {['1 mile', '3K', '5K', '10K', '10 miles', 'Half marathon', 'Marathon'][i]}
                    </option>
                  ))}
                  <option value="custom">Custom</option>
                </select>
              </label>
              {custom && (
                <label>
                  Distance ({unit(mi)})
                  <input
                    key={unit(mi)}
                    type="number"
                    step="any"
                    defaultValue={p.metres / factor}
                    onChange={(e) => patch({ metres: +e.target.value * factor })}
                  />
                </label>
              )}
              <div className="line">
                Target
                <Switch items={['Complete', 'Finish', 'Speed']} value={target} change={kind} />
              </div>
              {target === 'Finish' && (
                <div className="line">
                  Finish time
                  <div className="time">
                    {[3600, 60, 1].map((d, i) => (
                      <label key={d}>
                        <input
                          type="number"
                          min="0"
                          max={i ? 59 : 99}
                          value={Math.floor(p.seconds / d) % (i ? 60 : 100)}
                          onChange={(e) =>
                            patch({
                              seconds:
                                p.seconds +
                                (Math.min(i ? 59 : 99, Math.max(0, Math.floor(+e.target.value))) -
                                  (Math.floor(p.seconds / d) % (i ? 60 : 100))) *
                                  d,
                            })
                          }
                        />
                        {'hms'[i]}
                      </label>
                    ))}
                  </div>
                </div>
              )}
              {target === 'Speed' && (
                <label>
                  Speed ({mi ? 'mph' : 'km/h'})
                  <input
                    type="number"
                    step="any"
                    value={speed}
                    onChange={(e) => {
                      error('');
                      speedText(e.target.value);
                    }}
                  />
                </label>
              )}
            </>
          )}
          {race && (
            <div className="line">
              Plan by
              <Switch
                items={['Weeks', 'Event date']}
                value={byDate ? 'Event date' : 'Weeks'}
                change={(x) => {
                  mode(x === 'Event date');
                  if (x === 'Weeks') patch({ event: add(today, p.weeks * 7) });
                }}
              />
            </div>
          )}
          {byDate && (
            <label>
              Race day
              <input
                type="date"
                min={add(today, 28)}
                value={p.event}
                onChange={(e) => {
                  const v = e.target.value;
                  patch({
                    event: v,
                    weeks: v
                      ? Math.max(4, Math.min(30, Math.floor((epoch(v) - epoch(today)) / 7)))
                      : p.weeks,
                  });
                }}
              />
            </label>
          )}
          <div className="line">
            <b>Plan duration</b>
            <span className="mono">{p.weeks} weeks</span>
          </div>
          <input
            type="range"
            className="swiss-slider"
            aria-label="Plan weeks"
            min="4"
            max="30"
            value={p.weeks}
            onChange={(e) => {
              const weeks = +e.target.value;
              patch({ weeks, event: byDate ? p.event : add(today, weeks * 7) });
            }}
          />
          <div className="line muted">
            <span>4 weeks</span>
            <span>30 weeks</span>
          </div>
          {event && (
            <span>
              Start {dateLabel(event.start)} ·{' '}
              {race ? 'Race ' + p.event : 'Finish ' + event.dates.at(-1)}
            </span>
          )}
        </div>
      )}
      {step === 2 && (
        <div className="panel stack">
          <h2>Running history</h2>
          <label>
            Training preference
            <select
              className="plan-select"
              value={p.experience}
              onChange={(e) => patch({ experience: +e.target.value as Plan['experience'] })}
            >
              {levels.map((l, i) => (
                <option key={l} value={i + 1}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          {(['reported', 'limit'] as const).map((field, i) => (
            <label key={field}>
              {i ? 'Weekly limit' : 'Recent weekly average'} ({unit(mi)})
              <input
                type="number"
                min="0"
                step="any"
                defaultValue={+(p[field] / factor).toFixed(2)}
                onChange={(e) => patch({ [field]: +e.target.value * factor })}
              />
            </label>
          ))}
          <label>
            Pause for a current limitation
            <input
              type="checkbox"
              checked={!p.cleared}
              onChange={(e) => patch({ cleared: !e.target.checked })}
            />
          </label>
          <label>
            I regularly do faster running or strides
            <input
              type="checkbox"
              checked={!!p.structured}
              onChange={(e) => patch({ structured: e.target.checked })}
            />
          </label>
          <label>
            I have familiar hills for training
            <input
              type="checkbox"
              checked={!!p.hills}
              onChange={(e) => patch({ hills: e.target.checked })}
            />
          </label>
          <p>Start with familiar training. Your recent runs guide how much to do.</p>
        </div>
      )}
      {step === 3 && (
        <>
          <div className="panel">
            <h2>Availability</h2>
            <label>
              Maximum runs per week
              <input
                type="number"
                min={1}
                max={7}
                value={p.days ?? 4}
                onChange={(e) => patch({ days: +e.target.value })}
              />
            </label>
            <p>Minutes available each day. Set zero for rest and mark preferred long days.</p>
          </div>
          {days.map((d, i) => (
            <div key={d} className="hairline-row">
              <b>{d}</b>
              <label>
                <input
                  type="number"
                  min="0"
                  max="1440"
                  aria-label={d + ' minutes'}
                  value={p.caps[i]}
                  onChange={(e) => caps(i, +e.target.value)}
                />{' '}
                min
              </label>
              <button
                className="btn-flat"
                aria-pressed={p.long.includes(i)}
                disabled={!p.caps[i]}
                onClick={() =>
                  patch({
                    long: p.long.includes(i) ? p.long.filter((x) => x !== i) : [...p.long, i],
                  })
                }
              >
                {p.caps[i] ? 'Long day' : 'Rest'}
              </button>
            </div>
          ))}
        </>
      )}
      {step === 4 && info && (
        <>
          <div className="panel">
            <h2>Review your calendar</h2>
            <p>
              {p.weeks} weeks · {info.dates.start} – {info.dates.dates.at(-1)}
            </p>
          </div>
          {race && (
            <Row
              title={distance(p.metres, mi) + ' · ' + p.event}
              sub={
                p.seconds
                  ? clock(p.seconds) +
                    ' finish · ' +
                    clock((p.seconds * factor) / p.metres) +
                    ' /' +
                    unit(mi)
                  : 'Completion goal'
              }
            />
          )}
          <Row title={info.runner.label} sub="Starting approach · updated as you run" />
          <Row
            title={distance(p.limit, mi) + ' weekly limit'}
            sub={
              p.cleared
                ? 'Long days · ' + (p.long.map((i) => days[i]).join(', ') || 'None')
                : 'Training paused'
            }
          />
          <p className="panel">
            {summary} {race && p.seconds > 0 ? 'Training uses current effort.' : ''}
          </p>
        </>
      )}
      <div className="panel stack">
        {err && <p role="alert">{err}</p>}
        <CTA text={step === 4 ? 'Save ' + p.weeks + '-week calendar' : 'Continue'} onClick={next} />
      </div>
    </>
  );
}
