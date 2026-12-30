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
import { runningPlan, type Plan } from '../core/running';
import { mergeRuns, type Imported } from '../core/history';
import { editError } from '../core/edits';
import { Welcome, QuickPlan, Fitness } from './start';
import { Connections, useServices, Coach } from './connections';
import { icons } from './illustrations';
import { CTA, Featured, Row, Stats, Switch } from './widgets';
import { Wizard } from './plan';
import { Route, Routes } from './routes';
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
  const example = !android && new URLSearchParams(location.search).get('demo') === '1';
  const [chosen, savePlan] = useSaved<Plan | null>(
    'plan',
    example ? { ...initial(today), metres: 10000, seconds: 2880 } : null,
  );
  const [explored, enter] = useSaved('explore', false);
  const [imported, replace] = useSaved<Imported[]>('imports', []);
  const [connecting, connect] = useState(false);
  const service = useServices();
  const [editing, details] = useState<Plan | null>(null),
    [switching, switchPlan] = useState(false);
  const [moving, move] = useState(''),
    [destination, to] = useState(''),
    [booking, book] = useState<Card | null>(null);
  // Unplanned sessions still need a time and distance budget. Never persist this as a goal.
  const plan = useMemo<Plan>(
    () =>
      chosen ?? {
        ...initial(today),
        experience: 1,
        reported: 0,
        seconds: 0,
        mode: 'fitness',
        days: 3,
        structured: false,
        caps: Array(7).fill(1440),
        limit: 100000,
        paused: true,
      },
    [chosen, today],
  );
  const active = !!chosen && plan.cleared && !plan.paused;
  const eventPlan = !plan.mode || plan.mode === 'race';
  const [agenda, schedule] = useSaved<Record<string, { id: string; card: Card }>>('agenda', {});
  const [scheduledDay, when] = useState(today);
  const [issue, warn] = useState('');
  const [splitId, expand] = useState('');
  const [rows, refresh] = useState(() => load<Activity[]>('activities', []));
  const history = useMemo(
    () => (example ? samples(today) : mergeRuns(rows, imported)),
    [today, example, rows, imported],
  );
  const assigned =
    !active || plan.skipped?.includes(today) || history.some((r) => r.day === today)
      ? undefined
      : agenda[today];
  const available =
    !chosen ||
    (active &&
      !plan.skipped?.includes(today) &&
      !history.some((r) => r.day === today) &&
      !!plan.caps[dow(today)]);
  const [focus, choose] = useState(''),
    [pick, select] = useState('');
  useEffect(() => select(''), [today]);
  const [fav, stars] = useSaved<string[]>('favorites', []);
  const [storedRoute, attach] = useSaved<Route | null>('route', null);
  const route = storedRoute?.geo?.length ? storedRoute : null;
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
  const dates = calendar(plan.event, plan.weeks);
  const generated = useMemo(
    () => runningPlan(today, plan, history, agenda),
    [today, plan, history, agenda],
  );
  const { runner } = generated;
  const currentDay = generated.days.find((d) => d.day === today);
  const nextSession = generated.days.find((d) => d.day > today && d.primary);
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
      const actual = history.filter((a) => a.day >= monday && a.day <= today);
      if (
        !available ||
        fixed.seconds > plan.caps[dow(today)] * 60 ||
        actual.reduce((n, a) => n + a.metres, 0) + fixed.metres > plan.limit
      ) {
        alert('Check today’s availability, completed runs and weekly limit before starting.');
        return;
      }
    }
    open({
      session: crypto.randomUUID(),
      day: local(),
      card: c,
      track: chosen ? runner.level : undefined,
      slot,
    });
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
  function assign(card: Card, day: string, from = '') {
    if (!chosen) return;
    const next = { ...agenda };
    if (from) delete next[from];
    const reason = editError(today, plan, history, next, day, card);
    if (reason) {
      warn(reason);
      return;
    }
    next[day] = { id: agenda[from]?.id || crypto.randomUUID(), card };
    if (from && from !== day)
      savePlan({ ...plan, skipped: [...new Set([...(plan.skipped ?? []), from])] });
    schedule(next);
    move('');
    book(null);
    edit(false);
    view('Schedule');
    go('Calendar');
    warn('');
    week(Math.floor((epoch(day) - epoch(dates.start)) / 7) - offset);
  }
  function skipDay(day: string) {
    const skipped = new Set(plan.skipped);
    if (skipped.has(day)) skipped.delete(day);
    else skipped.add(day);
    savePlan({ ...plan, skipped: [...skipped] });
    if (agenda[day]) {
      const next = { ...agenda };
      delete next[day];
      schedule(next);
    }
    move('');
    warn('');
  }
  function save(p: Plan) {
    const changes = Object.keys(agenda).filter(
      (d) => d >= today && !history.some((r) => r.day === d),
    );
    if (changes.length) {
      if (
        !confirm(
          'Rebuild the schedule and clear ' +
            changes.length +
            ' upcoming custom sessions? Completed runs stay in Progress.',
        )
      )
        return;
      schedule(Object.fromEntries(Object.entries(agenda).filter(([d]) => !changes.includes(d))));
    }
    select('');
    savePlan(p);
    details(null);
    switchPlan(false);
    enter(true);
    week(0);
    view('Schedule');
    go('Calendar');
  }
  function goPlan() {
    settings(false);
    details(null);
    switchPlan(false);
    go('Plan');
    enter(true);
  }
  const common = { mi, units, today, rows: history, connect: () => connect(true) };

  if (!pending && !saved && !chosen && !explored && !rows.length)
    return (
      <div className="phone">
        {connecting ? (
          <main className="screen-body">
            <Connections
              {...service}
              mi={mi}
              today={today}
              existing={imported}
              replace={replace}
              close={() => connect(false)}
            />
          </main>
        ) : (
          <Welcome
            {...common}
            start={goPlan}
            run={() => {
              enter(true);
              show(manual(1, 1200, false, 0));
            }}
            skip={() => enter(true)}
          />
        )}
      </div>
    );
  return (
    <div className="phone">
      {connecting && (
        <main className="screen-body connection-overlay">
          <Connections
            {...service}
            mi={mi}
            today={today}
            existing={imported}
            replace={replace}
            close={() => connect(false)}
          />
        </main>
      )}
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
          <header className="app-header" inert={connecting}>
            <h1 className="app-header-title">{profile ? 'AeroStride' : tab}</h1>
            <div className="app-header-right">
              <button className="sensor-box mono" onClick={() => settings(!profile)}>
                <span className="sensor-dot gps" />
                {example ? 'Demo' : saved ? 'Reopen run' : 'On device'} · {unit(mi)}
              </button>
              <button
                className="avatar-circle"
                aria-label="Settings"
                onClick={() => settings(!profile)}
              >
                {profile ? '×' : 'AS'}
              </button>
            </div>
          </header>
          <main
            className="screen-body"
            inert={connecting}
            key={
              profile
                ? 'settings'
                : tab + (builder ? 'builder' : '') + (editing ? 'details' : switching ? 'new' : '')
            }
          >
            {profile ? (
              <>
                <div className="panel line">
                  Display units
                  <Switch items={['km', 'mi']} value={unit(mi)} change={(v) => units(v === 'mi')} />
                </div>
                <Row
                  title="Account & connections"
                  sub={service.services.email || 'Aero · Intervals.icu · TCX · AI coach'}
                  onClick={() => connect(true)}
                />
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
                  sub="Training preferences guide the first sessions. Completed runs refine future suggestions."
                />
                <div className="panel">
                  <CTA text="Done" onClick={() => settings(false)} />
                </div>
              </>
            ) : (
              <>
                {saved && (
                  <Row
                    title="Reopen saved session"
                    sub={saved.card.title}
                    onClick={() => open(saved)}
                  />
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
                    {!chosen ? (
                      <>
                        <div className="panel stack">
                          <h2>Ready when you are.</h2>
                          <p>Run on your own or build a plan around your week.</p>
                          <CTA
                            text={android ? 'Just run' : 'Preview a run'}
                            onClick={() => show(manual(1, 1200, false, 0))}
                          />
                          <button className="secondary" onClick={goPlan}>
                            Build a plan <span>→</span>
                          </button>
                        </div>
                        <Row
                          title="Account & connections"
                          sub="Sign in or bring your recent runs"
                          onClick={() => connect(true)}
                        />
                      </>
                    ) : (
                      <>
                        <div className="panel stack">
                          <div className="line">
                            <b>
                              {generated.title} · {currentDay?.phase ?? 'Outside plan'}
                            </b>
                            <small>
                              <button className="link" onClick={goPlan}>
                                My plan
                              </button>
                            </small>
                          </div>
                          {generated.warning && <p>{generated.warning}</p>}
                          {selected && !assigned && !generated.warning && (
                            <p>{currentDay?.reason}</p>
                          )}
                        </div>
                        {selected ? (
                          <>
                            <Featured card={selected.card} label={selected.label} mi={mi} />
                            {currentDay?.review && !generated.warning && !assigned && (
                              <p className="panel">
                                Today’s suggestion will adjust as you log more runs.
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
                              {!active
                                ? 'Training paused'
                                : history.some((a) => a.day === today)
                                  ? 'Run saved'
                                  : today === plan.event
                                    ? eventPlan
                                      ? 'Race day'
                                      : 'Plan complete'
                                    : 'Rest day'}
                            </h2>
                            <p>
                              {!active
                                ? 'Review your limitation in Plan.'
                                : history.some((a) => a.day === today)
                                  ? 'See Calendar → Progress.'
                                  : (currentDay?.reason ??
                                    (today < dates.start
                                      ? 'Your plan starts ' + dateLabel(dates.start)
                                      : 'Review your next goal in Plan.'))}
                            </p>
                          </div>
                        )}
                        {!selected && active && nextSession?.primary && (
                          <Row
                            title={'Next · ' + nextSession.primary.card.title}
                            sub={dateLabel(nextSession.day)}
                            onClick={() => {
                              week(
                                Math.floor((epoch(nextSession.day) - epoch(dates.start)) / 7) -
                                  offset,
                              );
                              view('Schedule');
                              go('Calendar');
                            }}
                          />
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
                              onClick={() =>
                                show(selected.card, assigned?.id ?? crypto.randomUUID())
                              }
                            />
                          </div>
                        )}
                        {android && service.services.provider && !!rec.length && !assigned && (
                          <Coach
                            key={today + rec.map((r) => r.card.workout.id).join()}
                            provider={service.services.provider}
                            options={rec}
                            mi={mi}
                            select={select}
                          />
                        )}
                      </>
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
                          ? route.name + ' · ' + distance(route.distKm * 1000, mi)
                          : 'Use GPS, draw a route or import GPX'
                      }
                      onClick={() => go('Routes')}
                    />
                    <div className="readiness-block">
                      <div className="readiness-header">Last seven days</div>
                      <div className="readiness-status-row">
                        <div>
                          <b>
                            {chosen && !active
                              ? 'Training paused'
                              : stats.sessions
                                ? 'Recent running'
                                : 'No runs yet'}
                          </b>
                          <p>
                            {example
                              ? 'Sample history'
                              : imported.length
                                ? 'Local and imported runs'
                                : 'Recorded locally'}
                          </p>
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
                      title="Recent distance"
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
                              repeat === 1
                                ? v === 'Metres'
                                  ? 5000
                                  : 1200
                                : v === 'Metres'
                                  ? 400
                                  : 60,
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
                          {chosen && (
                            <>
                              {' '}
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
                                Manual session. Confirm time and mileage before starting. Mixed
                                totals use estimates.
                              </p>
                              <button
                                className="btn-flat"
                                disabled={!scheduledDay}
                                onClick={() => assign(custom!, scheduledDay)}
                              >
                                Add to calendar
                              </button>
                              {issue && <p role="alert">{issue}</p>}
                            </>
                          )}
                          <CTA
                            disabled={!available}
                            text={android ? 'Open outdoor recorder' : 'Open preview'}
                            onClick={() => show(custom!)}
                          />
                          {!available && <p>Training is paused or today is a rest day.</p>}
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
                            <Row title={c.title} sub={'Coach review · ' + c.detail} />
                          ) : (
                            <Featured card={c} label={c.format} mi={mi} />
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
                            {c.access === 'plan' && active && (
                              <button
                                className="link"
                                onClick={() => {
                                  book(c);
                                  when(today < dates.start ? dates.start : today);
                                  warn('');
                                }}
                              >
                                Schedule
                              </button>
                            )}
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
                          {booking === c && (
                            <div className="pick-run">
                              <label>
                                Run date
                                <input
                                  type="date"
                                  min={today < dates.start ? dates.start : today}
                                  max={dates.dates.at(-1)}
                                  value={scheduledDay}
                                  onChange={(e) => {
                                    when(e.target.value);
                                    warn('');
                                  }}
                                />
                              </label>
                              <p>Replaces the suggestion on that date. Other days will adjust.</p>
                              {issue && <p role="alert">{issue}</p>}
                              <CTA text="Add to calendar" onClick={() => assign(c, scheduledDay)} />
                              <button className="link" onClick={() => book(null)}>
                                Cancel
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </>
                  ))}
                {tab === 'Routes' && (
                  <Routes
                    services={service.services}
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
                      !chosen ? (
                        <div className="panel stack">
                          <h2>No active plan</h2>
                          <CTA text="Build a plan" onClick={goPlan} />
                        </div>
                      ) : (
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
                            title={generated.title + ' · ' + generated.days[current * 7].phase}
                            sub={
                              generated.days
                                .slice(current * 7, current * 7 + 7)
                                .filter(
                                  (x) =>
                                    x.primary ||
                                    agenda[x.day] ||
                                    history.some((a) => a.day === x.day),
                                ).length + ' outings · Recalculated from recorded runs'
                            }
                          />
                          {generated.warning && <p className="panel">{generated.warning}</p>}
                          {period.map((d, i) => {
                            const planned = generated.days[current * 7 + i];
                            const cap = active ? plan.caps[dow(d)] : 0;
                            const actual = history.filter((r) => r.day === d);
                            return (
                              <div key={d}>
                                <div className="cal-day-row">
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
                                          {cap
                                            ? 'Manual · ' + total(agenda[d].card, mi)
                                            : 'Paused · rest'}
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
                                          {total(planned.primary.card, mi)} ·{' '}
                                          {planned.primary.card.focus}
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
                                {!!cap &&
                                  d >= today &&
                                  !actual.length &&
                                  (agenda[d] || planned.primary || plan.skipped?.includes(d)) && (
                                    <div className="day-actions">
                                      <button className="btn-flat" onClick={() => skipDay(d)}>
                                        {plan.skipped?.includes(d) ? 'Restore' : 'Skip'}
                                      </button>
                                      {!plan.skipped?.includes(d) && (
                                        <button
                                          className="btn-flat"
                                          onClick={() => {
                                            move(moving === d ? '' : d);
                                            to('');
                                            warn('');
                                          }}
                                        >
                                          Move
                                        </button>
                                      )}
                                      {planned.alternatives.map((a) => (
                                        <button
                                          key={a.label}
                                          className="btn-flat"
                                          onClick={() => {
                                            move(d);
                                            assign(a.card, d);
                                          }}
                                        >
                                          {a.label}
                                        </button>
                                      ))}
                                      {moving === d && (
                                        <>
                                          <input
                                            type="date"
                                            aria-label="Move to date"
                                            value={destination}
                                            min={today < dates.start ? dates.start : today}
                                            max={dates.dates.at(-1)}
                                            onChange={(e) => {
                                              to(e.target.value);
                                              warn('');
                                            }}
                                          />
                                          <button
                                            className="link"
                                            disabled={!destination || destination === d}
                                            onClick={() =>
                                              assign(
                                                agenda[d]?.card ?? planned.primary!.card,
                                                destination,
                                                d,
                                              )
                                            }
                                          >
                                            Confirm move
                                          </button>
                                          {issue && <p role="alert">{issue}</p>}
                                        </>
                                      )}
                                    </div>
                                  )}
                              </div>
                            );
                          })}
                          <Row
                            title={
                              eventPlan
                                ? 'Race · ' + dateLabel(plan.event)
                                : 'Plan ends · ' + dateLabel(add(plan.event, -1))
                            }
                            sub={
                              !eventPlan
                                ? generated.title
                                : distance(plan.metres, mi) +
                                  ' · ' +
                                  (plan.seconds ? clock(plan.seconds) : 'Complete')
                            }
                            onClick={() => go('Plan')}
                          />
                        </>
                      )
                    ) : (
                      <>
                        <div className="panel stack">
                          <h2>Last seven days</h2>
                          <div className="bars">
                            {Array.from({ length: 7 }, (_, i) => {
                              const d = add(from, i),
                                n = history
                                  .filter((a) => a.day === d)
                                  .reduce((v, a) => v + a.metres, 0);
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
                            {example
                              ? 'Sample activities'
                              : imported.length
                                ? 'Local & imported activities'
                                : 'Local activities'}{' '}
                            {chosen ? '· Weekly limit ' + distance(plan.limit, mi) : ''}
                          </p>
                        </div>
                        {history.length === 0 && <p className="panel">No runs recorded yet.</p>}
                        {[...history]
                          .sort((a, b) => b.day.localeCompare(a.day))
                          .map((a) => (
                            <div key={a.id}>
                              <Row
                                onClick={
                                  a.laps?.length
                                    ? () => expand(splitId === a.id ? '' : a.id)
                                    : undefined
                                }
                                title={dateLabel(a.day) + ' · ' + distance(a.metres, mi)}
                                sub={
                                  clock(a.activeMs / 1000) +
                                  ((a as Imported).source ? ' · ' + (a as Imported).source : '') +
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
                {tab === 'Plan' &&
                  (editing ? (
                    <>
                      <div className="panel">
                        <button className="link" onClick={() => details(null)}>
                          ← Cancel changes
                        </button>
                      </div>
                      <Wizard
                        plan={editing}
                        mi={mi}
                        units={units}
                        rows={history}
                        today={today}
                        save={save}
                      />
                    </>
                  ) : !chosen || switching ? (
                    <QuickPlan
                      {...common}
                      save={save}
                      advanced={details}
                      cancel={() => (chosen ? switchPlan(false) : go('Today'))}
                    />
                  ) : (
                    <>
                      <div className="panel stack">
                        <div className="eyebrow mono">
                          {!active
                            ? 'PAUSED'
                            : today >= dates.event
                              ? 'COMPLETE'
                              : today < dates.start
                                ? 'UPCOMING'
                                : 'MY PLAN'}
                        </div>
                        <h2>
                          {eventPlan ? distance(plan.metres, mi) + ' race plan' : generated.title}
                        </h2>
                        <p>
                          {plan.weeks} weeks · {dateLabel(dates.start)} –{' '}
                          {dateLabel(eventPlan ? plan.event : add(plan.event, -1))}
                        </p>
                        <p>
                          Up to {plan.days ?? 4} runs per week · {distance(plan.limit, mi)} limit
                        </p>
                        {generated.warning && <p>{generated.warning}</p>}
                        <CTA text="Edit plan" onClick={() => details(plan)} />
                      </div>
                      <Fitness rows={history} today={today} plan={plan} mi={mi} />
                      <Row
                        title="View schedule"
                        sub="Move, swap or skip a session"
                        onClick={() => {
                          week(0);
                          view('Schedule');
                          go('Calendar');
                        }}
                      />
                      <Row
                        title={plan.paused ? 'Resume plan' : 'Pause plan'}
                        sub="Keep your dates and completed runs"
                        onClick={() => savePlan({ ...plan, paused: !plan.paused })}
                      />
                      <Row
                        title="Switch plan"
                        sub="Choose a new goal. Keep completed runs."
                        onClick={() => switchPlan(true)}
                      />
                      <Row
                        title="Account & connections"
                        sub="Import running history · Set up AI coach"
                        onClick={() => connect(true)}
                      />
                      <Row
                        title="End plan"
                        sub="Return to running without a plan"
                        onClick={() => {
                          if (
                            confirm(
                              'End this plan and clear upcoming sessions? Your activity history stays on this device.',
                            )
                          ) {
                            enter(true);
                            schedule({});
                            savePlan(null);
                            select('');
                            go('Today');
                          }
                        }}
                      />
                    </>
                  ))}
              </>
            )}
          </main>
          <nav className="bottom-nav" inert={connecting}>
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
                  if (t !== tab) {
                    details(null);
                    switchPlan(false);
                    book(null);
                    move('');
                    warn('');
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
