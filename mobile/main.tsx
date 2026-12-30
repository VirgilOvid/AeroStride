import { createRoot } from 'react-dom/client';
import { useEffect, useMemo, useState } from 'react';
import { activity, calendar, progress, Activity, RunStatus, epoch } from '../core/index';
import {
  initial,
  library,
  total,
  samples,
  Card,
  focuses,
  distance,
  dateLabel,
  local,
  days,
  add,
  dow,
  manual,
  clock,
  unit,
  scale,
} from './model';
import { splitTime, Lap } from '../core/telemetry';
import { runningPlan } from '../core/running';
import { icons } from './illustrations';
import { CTA, Featured, Row, Stats, Switch } from './widgets';
import { Wizard } from './plan';
import { Route, Routes, sample } from './routes';
import { Hud } from './hud';
import { Pending, android } from './recorder';
import { useSaved, load, store } from './storage';
import './prototype.css';
import './style.css';

const tabs = ['Today', 'Library', 'Routes', 'Calendar', 'Plan'];
function App() {
  const [today, date] = useState(() => local());
  useEffect(() => {
    const timer = setInterval(() => date(local()), 15000);
    return () => clearInterval(timer);
  }, []);
  const [tab, go] = useState('Today'),
    [mi, units] = useSaved('miles', false);
  const [plan, savePlan] = useSaved(
    'plan',
    android
      ? {
          ...initial(today),
          metres: 5000,
          days: 3,
          structured: false,
          reported: 0,
          experience: 1 as const,
          seconds: 0,
        }
      : { ...initial(today), metres: 10000, seconds: 2880 },
  );
  const [agenda, schedule] = useSaved<Record<string, { id: string; card: Card }>>('agenda', {});
  const [scheduledDay, when] = useState(today);
  const [issue, warn] = useState('');
  const [splitId, expand] = useState('');
  const [rows, refresh] = useState(() => load<Activity[]>('activities', []));
  const assigned = rows.some((r) => r.day === today) ? undefined : agenda[today];
  const available = !rows.some((r) => r.day === today) && !!plan.cleared && !!plan.caps[dow(today)];
  const [focus, choose] = useState(''),
    [pick, select] = useState('');
  useEffect(() => select(''), [today]);
  const [fav, stars] = useSaved<string[]>('favorites', []);
  const [route, attach] = useSaved<Route | null>('route', android ? null : sample);
  const [page, week] = useState(0),
    [mode, view] = useState('Schedule');
  const [pending, open] = useState<Pending | null>(null);
  const [saved, restore] = useState<Pending | null>(() => load('pending', null));
  const [search, query] = useState(''),
    [filter, change] = useState('All');
  const [builder, edit] = useState(false),
    [profile, settings] = useState(false);
  const [repeat, reps] = useState(android ? 1 : 4),
    [target, value] = useState(android ? 1200 : 400),
    [rest, recovery] = useState(90),
    [restUnit, setRestUnit] = useState('Seconds'),
    [measure, type] = useState(android ? 'Seconds' : 'Metres');
  let custom: Card | null = null;
  try {
    custom = manual(repeat, target, measure === 'Metres', rest, restUnit === 'Metres');
  } catch {}
  const example = !android;
  const history = useMemo(() => (example ? samples(today) : rows), [today, example, rows]);
  const dates = calendar(plan.event, plan.weeks);
  const generated = useMemo(
    () => runningPlan(today, plan, history, agenda),
    [today, plan, history, agenda],
  );
  const { runner } = generated;
  const currentDay = generated.days.find((d) => d.day === today);
  const rec = currentDay?.primary
    ? [{ label: 'Recommended', card: currentDay.primary.card }, ...currentDay.alternatives]
    : [];
  const selected =
    assigned && available
      ? { card: assigned.card, label: 'Scheduled' }
      : (rec.find((x) => x.card.workout.id === pick) ?? rec[0]);
  const offset = Math.max(
    0,
    Math.min(plan.weeks - 1, Math.floor((epoch(today) - epoch(dates.start)) / 7)),
  );
  const current = Math.max(0, Math.min(plan.weeks - 1, page + offset));
  const period = dates.dates.slice(current * 7, current * 7 + 7);
  const from = add(today, -6),
    stats = progress(history, from, today);
  const last = progress(history, add(today, -30), add(today, -1));
  const filtered = library.filter(
    (c) =>
      (filter === 'All' || fav.includes(c.workout.id)) &&
      (!focus || c.focus === focus) &&
      [c.workout.id, c.title, c.focus, c.detail, c.format]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const focusButtons = (
    <div className="focus-grid">
      {focuses.map((f) => (
        <button
          key={f}
          className={'focus-tile ' + (tab === 'Library' && focus === f ? 'active' : '')}
          aria-pressed={tab === 'Library' && focus === f}
          onClick={() => {
            choose(tab === 'Library' && focus === f ? '' : f);
            query('');
            change('All');
            edit(false);
            go('Library');
          }}
        >
          {f}
        </button>
      ))}
    </div>
  );
  function show(c: Card, slot?: string) {
    if (android && saved) {
      open(saved);
      return;
    }
    if (android && c.workout.status === 'manual') {
      const fixed = generated.budget(c);
      const monday = add(today, -dow(today));
      const actual = rows.filter((a) => a.day >= monday && a.day <= today);
      if (
        !available ||
        fixed.seconds > plan.caps[dow(today)] * 60 ||
        actual.reduce((n, a) => n + a.metres, 0) + fixed.metres > plan.limit
      ) {
        alert('Check today’s availability, completed runs and weekly limit before starting.');
        return;
      }
    }
    open({ session: crypto.randomUUID(), day: local(), card: c, track: runner.level, slot });
  }
  function close() {
    open(null);
    restore(load<Pending | null>('pending', null));
  }
  function finish(s: RunStatus, laps: Lap[]) {
    if (!pending || s.session !== pending.session) return;
    try {
      if (s.frame.activeMs > 0) {
        const row = activity(s, pending.day, pending.slot);
        row.load =
          pending.card.workout.status === 'manual'
            ? 'quality'
            : pending.card.focus === 'Long'
              ? 'long'
              : pending.card.focus === 'Easy'
                ? 'easy'
                : 'quality';
        row.workoutId = pending.card.workout.id;
        row.laps = laps;
        row.mixedLong = row.workoutId === 'AS-NEG';
        const next = [...rows.filter((a) => a.id !== row.id), row];
        store('activities', next);
        refresh(next);
      }
      store('pending', null);
      close();
      go('Calendar');
      view('Progress');
    } catch {
      alert('Could not save the summary. The recording stays on this phone.');
    }
  }
  function create(d = today) {
    when(d);
    warn('');
    go('Library');
    edit(true);
  }
  function assign() {
    if (!custom) return;
    if (
      !plan.cleared ||
      !plan.caps[dow(scheduledDay)] ||
      scheduledDay < today ||
      scheduledDay < dates.start ||
      scheduledDay >= dates.event
    ) {
      warn('Choose an available day within the training window.');
      return;
    }
    if (scheduledDay === dates.dates.at(-1)) {
      warn('Keep the day before your race free.');
      return;
    }
    const dose = generated.budget(custom);
    const start = add(scheduledDay, -dow(scheduledDay));
    const inWeek = (d: string) => d >= start && d < add(start, 7);
    const completed = history.filter((a) => inWeek(a.day));
    const metreBudget =
      completed.reduce((n, a) => n + a.metres, 0) +
      Object.entries(agenda)
        .filter(([d, s]) => d !== scheduledDay && inWeek(d) && !rows.some((a) => a.sessionId === s.id))
        .reduce((n, [, s]) => n + generated.budget(s.card).metres, 0);
    if (agenda[scheduledDay] || rows.some((a) => a.day === scheduledDay)) {
      warn('This day already has a session.');
      return;
    }
    if (dose.seconds > plan.caps[dow(scheduledDay)] * 60 || metreBudget + dose.metres > plan.limit) {
      warn('The estimated totals exceed your time or distance limits.');
      return;
    }
    schedule({ ...agenda, [scheduledDay]: { id: crypto.randomUUID(), card: custom } });
    edit(false);
    view('Schedule');
    go('Calendar');
    week(Math.floor((epoch(scheduledDay) - epoch(dates.start)) / 7) - offset);
  }
  return (
    <div className="phone">
      {pending ? (
        <Hud
          key={pending.session}
          pending={pending}
          recover={saved?.session === pending.session}
          route={route}
          mi={mi}
          close={close}
          finish={finish}
        />
      ) : (
        <>
          <header className="app-header">
            <h1 className="app-header-title">{profile ? 'AeroStride' : tab}</h1>
            <div className="app-header-right">
              <button className="sensor-box mono" onClick={() => settings(!profile)}>
                <span className="sensor-dot gps" />
                {example ? 'Demo' : saved ? 'Reopen run' : 'On device'} · {unit(mi)}
              </button>
              <button className="avatar-circle" aria-label="Settings" onClick={() => settings(!profile)}>
                {profile ? '×' : 'AS'}
              </button>
            </div>
          </header>
          <main className="screen-body" key={profile ? 'settings' : tab + (builder ? 'builder' : '')}>
            {profile ? (
              <>
                <div className="panel line">
                  Display units
                  <Switch items={['km', 'mi']} value={unit(mi)} change={(v) => units(v === 'mi')} />
                </div>
                <Row
                  title={example ? 'Demo workspace' : 'Device workspace'}
                  sub={
                    example
                      ? 'Sample runs and recommendations. Previews never count toward your history.'
                      : 'Record today’s run or a custom session. Browsing the library opens previews only.'
                  }
                />
                <Row
                  title="Recording and sensors"
                  sub="Select an optional paired Bluetooth belt before starting an outdoor run. Missing heart rate stays blank."
                />
                <Row
                  title="Training status"
                  sub="Tracks are provisional. Readiness predictions, critical speed and performance forecasts are pending validation."
                />
                <div className="panel">
                  <CTA text="Done" onClick={() => settings(false)} />
                </div>
              </>
            ) : (
              <>
                {saved && (
                  <Row title="Reopen saved session" sub={saved.card.title} onClick={() => open(saved)} />
                )}
                {tab === 'Today' && (
                  <>
                    <div className="week-segments" aria-label="Last seven days">
                      {Array.from({ length: 7 }, (_, i) => (
                        <div
                          key={i}
                          className={
                            'week-seg ' +
                            (history.some((r) => r.day === add(from, i))
                              ? 'done'
                              : i === 6
                                ? 'active'
                                : '')
                          }
                        />
                      ))}
                    </div>
                    <div className="panel stack">
                      <div className="line">
                        <b>
                          {generated.race} · {currentDay?.phase ?? 'Outside plan'}
                        </b>
                        <small>
                          Track {runner.level} · {runner.label}
                        </small>
                      </div>
                      {generated.warning && <p>{generated.warning}</p>}
                      {selected && !assigned && <p>{currentDay?.reason}</p>}
                    </div>
                    {selected ? (
                      <>
                        <Featured card={selected.card} label={selected.label} mi={mi} />
                        {currentDay?.review && !assigned && (
                          <p className="panel">
                            Provisional time-based session. Review recent running before progressing.
                          </p>
                        )}
                        {!assigned &&
                          rec
                            .filter((x) => x !== selected)
                            .map((x) => (
                              <Row
                                key={x.label}
                                title={x.label + ' · ' + total(x.card, mi)}
                                sub={x.card.title + ' · ' + x.card.detail}
                                onClick={() => select(x.card.workout.id)}
                              />
                            ))}
                      </>
                    ) : (
                      <div className="panel stack">
                        <h2>
                          {!plan.cleared
                            ? 'Training paused'
                            : rows.some((a) => a.day === today)
                              ? 'Run saved'
                              : today === plan.event
                                ? 'Race day'
                                : 'Rest day'}
                        </h2>
                        <p>
                          {!plan.cleared
                            ? 'Review your limitation in Plan.'
                            : rows.some((a) => a.day === today)
                              ? 'See Calendar → Progress.'
                              : (currentDay?.reason ??
                                (today < dates.start
                                  ? 'Your plan starts ' + dateLabel(dates.start)
                                  : 'Review your next goal in Plan.'))}
                        </p>
                      </div>
                    )}
                    {selected && (
                      <div className="panel">
                        <CTA
                          text={
                            android
                              ? assigned
                                ? 'Open scheduled run'
                                : 'Open today’s run'
                              : 'Preview today’s session'
                          }
                          onClick={() => show(selected.card, assigned?.id ?? crypto.randomUUID())}
                        />
                      </div>
                    )}
                    {android && available && !assigned && !saved && (
                      <Row
                        title="Set up outdoor run"
                        sub="Custom time, distance or repeats"
                        onClick={() => create()}
                      />
                    )}
                    <div className="panel">
                      <b>Explore by focus</b>
                      {focusButtons}
                    </div>
                    <Row
                      title={route ? 'Attached route' : 'Choose a route'}
                      sub={
                        route
                          ? route.name + (route.source === 'gpx' ? ' · GPX' : ' · Illustration')
                          : 'Draw, explore loops or import GPX'
                      }
                      onClick={() => go('Routes')}
                    />
                    <div className="readiness-block">
                      <div className="readiness-header">Readiness</div>
                      <div className="readiness-status-row">
                        <div>
                          <b>
                            {!plan.cleared
                              ? 'Training paused'
                              : runner.distanceReview
                                ? 'History needed'
                                : 'Recent running'}
                          </b>
                          <p>{example ? 'Sample history' : 'Recorded locally'} · Last 7 days</p>
                        </div>
                        <span
                          className="readiness-sq"
                          style={{ background: plan.cleared ? '#5b9bff' : '#e83b2e' }}
                        />
                      </div>
                      <Stats
                        pairs={[
                          [unit(mi), +(stats.metres / scale(mi)).toFixed(1)],
                          ['Runs', stats.sessions],
                          ['Days', stats.days],
                          ['Minutes', Math.round(stats.activeMs / 60000)],
                        ]}
                      />
                    </div>
                    <Row
                      title="30-day distance review"
                      sub={
                        last.longestMeasuredM
                          ? 'Longest ' +
                            distance(last.longestMeasuredM, mi) +
                            ' · Review above ' +
                            distance(last.longestMeasuredM * 1.1, mi)
                          : 'No reliable distance available'
                      }
                    />
                  </>
                )}
                {tab === 'Library' &&
                  (builder ? (
                    <div className="panel stack">
                      <div className="line">
                        <h2>Custom run</h2>
                        <button className="link" onClick={() => edit(false)}>
                          Back
                        </button>
                      </div>
                      <div className="line">
                        <Switch
                          items={['Continuous', 'Repeats']}
                          value={repeat === 1 ? 'Continuous' : 'Repeats'}
                          change={(v) => {
                            reps(v === 'Continuous' ? 1 : 4);
                            value(
                              v === 'Continuous'
                                ? measure === 'Metres'
                                  ? 5000
                                  : 1200
                                : measure === 'Metres'
                                  ? 400
                                  : 60,
                            );
                          }}
                        />
                      </div>
                      <div className="line">
                        {repeat === 1 ? 'Run by' : 'Reps by'}
                        <Switch
                          items={['Seconds', 'Metres']}
                          value={measure}
                          change={(v) => {
                            type(v);
                            value(
                              repeat === 1 ? (v === 'Metres' ? 5000 : 1200) : v === 'Metres' ? 400 : 60,
                            );
                          }}
                        />
                      </div>
                      {repeat > 1 && (
                        <label>
                          Repetitions
                          <input
                            type="number"
                            min={1}
                            value={repeat}
                            onChange={(e) => reps(+e.target.value)}
                          />
                        </label>
                      )}
                      <label>
                        {measure} {repeat > 1 ? 'per rep' : 'total'}
                        <input
                          type="number"
                          min={1}
                          value={target}
                          onChange={(e) => value(+e.target.value)}
                        />
                      </label>
                      {repeat > 1 && (
                        <>
                          <div className="line">
                            Recovery
                            <Switch
                              items={['Seconds', 'Metres']}
                              value={restUnit}
                              change={(v) => {
                                setRestUnit(v);
                                recovery(v === 'Metres' ? 200 : 90);
                              }}
                            />
                          </div>
                          <label>
                            {restUnit} between reps
                            <input
                              type="number"
                              min={0}
                              value={rest}
                              onChange={(e) => recovery(+e.target.value)}
                            />
                          </label>
                        </>
                      )}
                      {custom ? (
                        <>
                          <Featured card={custom} label="Your session" mi={mi} />
                          <label>
                            Calendar date
                            <input
                              type="date"
                              min={today > dates.start ? today : dates.start}
                              max={dates.dates.at(-1)}
                              value={scheduledDay}
                              onChange={(e) => {
                                when(e.target.value);
                                warn('');
                              }}
                            />
                          </label>
                          <p>
                            Manual session. Confirm time and mileage before starting. Mixed totals use
                            estimates.
                          </p>
                          <button className="btn-flat" disabled={!scheduledDay} onClick={assign}>
                            Add to calendar
                          </button>
                          {issue && <p role="alert">{issue}</p>}
                          <CTA
                            disabled={!plan.cleared || !plan.caps[dow(today)]}
                            text={android ? 'Open outdoor recorder' : 'Open preview'}
                            onClick={() => show(custom!)}
                          />
                          {(!plan.cleared || !plan.caps[dow(today)]) && (
                            <p>Training is paused or today is a rest day.</p>
                          )}
                        </>
                      ) : (
                        <p>Check interval amounts and repeats.</p>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="lib-controls">
                        <div className="lib-search-row">
                          <input
                            type="search"
                            placeholder="Search workouts"
                            aria-label="Search workouts"
                            className="lib-search-input"
                            value={search}
                            onChange={(e) => query(e.target.value)}
                          />
                          <button className="btn-flat" onClick={() => create()}>
                            + Custom
                          </button>
                        </div>
                        <div className="line lib-filter">
                          <Switch items={['All', 'Favorites']} value={filter} change={change} />
                          <small>
                            {filtered.length} {filtered.length === 1 ? 'workout' : 'workouts'}
                          </small>
                          {focus && (
                            <button className="link" onClick={() => choose('')}>
                              Clear focus
                            </button>
                          )}
                        </div>
                        <div>{focusButtons}</div>
                      </div>
                      {!filtered.length && (
                        <p className="panel">No matches. Try All or clear your search.</p>
                      )}
                      {filtered.map((c) => (
                        <div className="library-entry" key={c.workout.id}>
                          {c.access === 'coach' ? (
                            <Row
                              title={c.title}
                              sub={'Coach review · Tracks ' + c.min + '–' + c.max + ' · ' + c.detail}
                            />
                          ) : (
                            <Featured
                              card={c}
                              label={
                                (c.min === c.max ? 'Track ' + c.min : 'Tracks ' + c.min + '–' + c.max) +
                                ' · ' +
                                c.format
                              }
                              mi={mi}
                            />
                          )}
                          <small className="pad-x">
                            {c.workout.id} ·{' '}
                            {c.access === 'coach'
                              ? 'Reference only'
                              : c.access === 'preview'
                                ? 'Preview only'
                                : 'Plan candidate'}
                          </small>
                          <div className="line pad-x">
                            <button
                              className="btn-flat"
                              aria-pressed={fav.includes(c.workout.id)}
                              onClick={() =>
                                stars(
                                  fav.includes(c.workout.id)
                                    ? fav.filter((id) => id !== c.workout.id)
                                    : [...fav, c.workout.id],
                                )
                              }
                            >
                              {fav.includes(c.workout.id) ? '★ Saved' : '☆ Favorite'}
                            </button>
                            {c.access !== 'coach' &&
                              c.sessions.map((workout, i) => (
                                <button
                                  key={workout.id}
                                  className="link"
                                  onClick={() => show({ ...c, workout })}
                                >
                                  {c.sessions.length > 1
                                    ? ['7 × 800 m', '6 × 1 km', '5 × 1200 m'][i]
                                    : 'Preview →'}
                                </button>
                              ))}
                          </div>
                        </div>
                      ))}
                    </>
                  ))}
                {tab === 'Routes' && (
                  <Routes
                    saved={route}
                    save={(r) => {
                      attach(r);
                      go('Today');
                    }}
                    mi={mi}
                  />
                )}
                {tab === 'Calendar' && (
                  <>
                    <div className="panel">
                      <Switch items={['Schedule', 'Progress']} value={mode} change={view} />
                    </div>
                    {mode === 'Schedule' ? (
                      <>
                        <div className="panel line">
                          <button
                            className="btn-flat"
                            disabled={!current}
                            aria-label="Previous week"
                            onClick={() => week(current - offset - 1)}
                          >
                            ←
                          </button>
                          <b>
                            Week {current + 1} / {plan.weeks}
                          </b>
                          <button
                            className="btn-flat"
                            aria-label="Next week"
                            disabled={current === plan.weeks - 1}
                            onClick={() => week(current - offset + 1)}
                          >
                            →
                          </button>
                        </div>
                        <Row
                          title={generated.race + ' · ' + generated.days[current * 7].phase}
                          sub={
                            generated.days
                              .slice(current * 7, current * 7 + 7)
                              .filter(
                                (x) =>
                                  x.primary || agenda[x.day] || history.some((a) => a.day === x.day),
                              ).length + ' outings · Recalculated from recorded runs'
                          }
                        />
                        {generated.warning && <p className="panel">{generated.warning}</p>}
                        {period.map((d, i) => {
                          const planned = generated.days[current * 7 + i];
                          const cap = plan.cleared ? plan.caps[dow(d)] : 0;
                          const actual = history.filter((r) => r.day === d);
                          return (
                            <div className="cal-day-row" key={d}>
                              <div className="cal-date-col">
                                <span className="cal-dow">{days[dow(d)]}</span>
                                <span className={'cal-num ' + (d === today ? 'today' : '')}>
                                  {dateLabel(d)}
                                </span>
                              </div>
                              <div className="cal-content">
                                {actual.length ? (
                                  actual.map((a) => (
                                    <b key={a.id}>
                                      {distance(a.metres, mi)} · {clock(a.activeMs / 1000)}
                                      <br />
                                    </b>
                                  ))
                                ) : agenda[d] ? (
                                  <>
                                    <b>{agenda[d].card.title}</b>
                                    <p>
                                      {cap ? 'Manual · ' + total(agenda[d].card, mi) : 'Paused · rest'}
                                    </p>
                                  </>
                                ) : planned.primary ? (
                                  <>
                                    <button
                                      className="link run-title"
                                      onClick={() => show(planned.primary!.card)}
                                    >
                                      {planned.primary.card.title}
                                    </button>
                                    <p>
                                      {total(planned.primary.card, mi)} · {planned.primary.card.focus}
                                      {planned.review ? ' · Provisional' : ''}
                                    </p>
                                  </>
                                ) : (
                                  <>
                                    <b>Rest</b>
                                    <p>{planned.reason}</p>
                                  </>
                                )}
                              </div>
                              {!actual.length && agenda[d] && (
                                <button
                                  className="link"
                                  onClick={() => {
                                    const next = { ...agenda };
                                    delete next[d];
                                    schedule(next);
                                  }}
                                >
                                  Remove
                                </button>
                              )}
                              {d >= today &&
                                !!cap &&
                                !actual.length &&
                                !agenda[d] &&
                                planned.primary && (
                                  <button className="link" onClick={() => create(d)}>
                                    Customize
                                  </button>
                                )}
                            </div>
                          );
                        })}
                        <Row
                          title={'Race · ' + dateLabel(plan.event)}
                          sub={
                            distance(plan.metres, mi) +
                            ' · ' +
                            (plan.seconds ? clock(plan.seconds) : 'Complete')
                          }
                          onClick={() => go('Plan')}
                        />
                      </>
                    ) : (
                      <>
                        <div className="panel stack">
                          <h2>Last seven days</h2>
                          <div className="bars">
                            {Array.from({ length: 7 }, (_, i) => {
                              const d = add(from, i),
                                n = history.filter((a) => a.day === d).reduce((v, a) => v + a.metres, 0);
                              return (
                                <div key={d}>
                                  <small>{+(n / scale(mi)).toFixed(1)}</small>
                                  <div
                                    style={{
                                      height: Math.max(
                                        2,
                                        (150 * n) / Math.max(1, ...history.map((a) => a.metres), n),
                                      ),
                                    }}
                                  />
                                  <small>{days[dow(d)]}</small>
                                </div>
                              );
                            })}
                          </div>
                          <Stats
                            pairs={[
                              [unit(mi), +(stats.metres / scale(mi)).toFixed(1)],
                              ['Time', clock(stats.activeMs / 1000)],
                              ['Runs', stats.sessions],
                              ['Days', stats.days],
                            ]}
                          />
                          <p>
                            {example ? 'Sample activities' : 'Local activities'} · Weekly limit{' '}
                            {distance(plan.limit, mi)}
                          </p>
                        </div>
                        {history.length === 0 && <p className="panel">No runs recorded yet.</p>}
                        {[...history]
                          .sort((a, b) => b.day.localeCompare(a.day))
                          .map((a) => (
                            <div key={a.id}>
                              <Row
                                onClick={
                                  a.laps?.length ? () => expand(splitId === a.id ? '' : a.id) : undefined
                                }
                                title={dateLabel(a.day) + ' · ' + distance(a.metres, mi)}
                                sub={
                                  clock(a.activeMs / 1000) +
                                  (a.unknownMs || a.estimatedMm ? ' · Distance uncertain' : '') +
                                  (a.finished ? '' : ' · Ended early') +
                                  (a.laps?.length ? ' · ' + a.laps.length + ' splits' : '')
                                }
                              />
                              {splitId === a.id &&
                                a.laps?.map((lap, i) => {
                                  const t = splitTime(lap, a.laps?.[i - 1]);
                                  return (
                                    <Row
                                      key={i}
                                      title={
                                        'Lap ' +
                                        (i + 1) +
                                        ' · ' +
                                        distance(t.metres, mi) +
                                        ' · ' +
                                        clock(t.seconds)
                                      }
                                      sub={
                                        (t.pace
                                          ? clock(t.pace * scale(mi)) + ' /' + unit(mi)
                                          : 'Pace unavailable') +
                                        (lap.bpm ? ' · ' + lap.bpm + ' bpm' : '') +
                                        (lap.manual ? ' · Manual' : '')
                                      }
                                    />
                                  );
                                })}
                            </div>
                          ))}
                      </>
                    )}
                  </>
                )}
                {tab === 'Plan' && (
                  <Wizard
                    plan={plan}
                    mi={mi}
                    units={units}
                    rows={history}
                    today={today}
                    save={(p) => {
                      if (
                        Object.keys(agenda).some(
                          (d) =>
                            d >= today &&
                            (d < calendar(p.event, p.weeks).start || d >= p.event || !p.caps[dow(d)]),
                        )
                      ) {
                        alert('Remove scheduled runs outside the new window or on rest days first.');
                        return;
                      }
                      select('');
                      savePlan(p);
                      week(0);
                      view('Schedule');
                      go('Calendar');
                    }}
                  />
                )}
              </>
            )}
          </main>
          <nav className="bottom-nav">
            {tabs.map((t, i) => (
              <button
                key={t}
                className={'nav-tab ' + (tab === t && !profile ? 'active' : '')}
                aria-current={tab === t && !profile ? 'page' : undefined}
                onClick={() => {
                  settings(false);
                  if (t === 'Library' && tab !== 'Library') {
                    choose('');
                    query('');
                    change('All');
                  }
                  go(t);
                  edit(false);
                }}
              >
                {icons[i]}
                <span>{t}</span>
              </button>
            ))}
          </nav>
        </>
      )}
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
