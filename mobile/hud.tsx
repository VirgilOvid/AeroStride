import { useEffect, useMemo, useState, useRef } from 'react';
import { paceWindow, recording, RunStatus, RunCommand, Step } from '../core/index';
import { adjustedPace, profile, clamp, paceSeconds, splitTime, Lap } from '../core/telemetry';
import { dose, clock, scale, unit, distance, total } from './model';
import { Chart } from './widgets';
import type { Route, Fix } from './routes';
import { RunMap, pct } from './runmap';
import { native, android, Pending, tick, preview, Device } from './recorder';
import { store, useSaved } from './storage';
import './hud.css';

const label = (step: Step) =>
  step.phase === 'work' || step.phase === 'drill'
    ? step.target === 'open'
      ? 'Run'
      : step.target.replaceAll('-', ' ')
    : step.phase === 'recover'
      ? step.target === 'stand'
        ? 'Rest'
        : step.target === 'jog-down'
          ? 'Jog down'
          : 'Recover'
      : step.phase === 'warmup'
        ? 'Warm-up'
        : step.phase === 'cooldown'
          ? 'Cool-down'
          : 'Walk';
const stepAmount = (step: Step, mi: boolean) =>
  step.seconds
    ? clock(step.seconds)
    : step.metres! >= 1600
      ? distance(step.metres!, mi)
      : step.metres! + ' m';
const views = ['HUD', 'Map + Stats', 'Splits'];
const times = (n: number) => clock(n);
function Hold({
  name,
  duration,
  action,
  disabled = false,
}: {
  name: string;
  duration: number;
  action: () => void;
  disabled?: boolean;
}) {
  const timer = useRef(0),
    [holding, set] = useState(false);
  const cancel = () => {
    window.clearTimeout(timer.current);
    timer.current = 0;
    set(false);
  };
  const begin = () => {
    if (disabled || timer.current) return;
    set(true);
    timer.current = window.setTimeout(() => {
      cancel();
      action();
    }, duration);
  };
  useEffect(() => {
    document.addEventListener('visibilitychange', cancel);
    window.addEventListener('blur', cancel);
    return () => {
      window.clearTimeout(timer.current);
      document.removeEventListener('visibilitychange', cancel);
      window.removeEventListener('blur', cancel);
    };
  }, []);
  useEffect(() => {
    if (disabled) cancel();
  }, [disabled]);
  return (
    <button
      disabled={disabled}
      className={'hold-key' + (holding ? ' pressing' : '')}
      onPointerDown={(e) => {
        if (e.isPrimary && e.button === 0) begin();
      }}
      onContextMenu={(e) => e.preventDefault()}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onBlur={cancel}
      onKeyDown={(e) => {
        if ([' ', 'Enter'].includes(e.key)) {
          e.preventDefault();
          if (!e.repeat) begin();
        }
      }}
      onKeyUp={cancel}
    >
      <i style={{ animationDuration: duration + 'ms' }} />
      <span>{name}</span>
    </button>
  );
}
function Metric({
  name,
  value,
  unit = '',
  sub = '',
}: {
  name: string;
  value: string;
  unit?: string;
  sub?: string;
}) {
  return (
    <div className="run-cell">
      <small>{name}</small>
      <strong className={value.length > 6 ? 'wide' : ''}>
        {value}
        <em>{unit}</em>
      </strong>
      {sub && <span>{sub}</span>}
    </div>
  );
}
function Gauge({
  target,
  raw,
  hr,
  cap,
  effort,
  mi,
  compact,
}: {
  target: number | null;
  raw: number | null;
  hr: number | null;
  cap: number | null;
  effort: string;
  mi: boolean;
  compact: boolean;
}) {
  const v = target && raw ? raw * scale(mi) : null;
  const span = mi ? 8 : 5;
  const pos =
    v && target
      ? clamp(0.5 + (target - v) / (6 * span))
      : cap && hr
        ? clamp(0.67 + (hr - cap) / 45)
        : null;
  const status = target
    ? v == null
      ? 'Waiting for pace'
      : v > target + span
        ? 'Slower'
        : v < target - span
          ? 'Faster'
          : 'In target'
    : cap
      ? hr == null
        ? 'Waiting for HR'
        : hr > cap
          ? 'Above cap'
          : 'Under cap'
      : 'Effort';
  const heading = target
    ? times(target - span) + '–' + times(target + span) + ' /' + unit(mi)
    : cap
      ? 'Cap ' + cap + ' bpm'
      : effort;
  return (
    <div className={'run-gauge' + (compact ? ' compact' : '')}>
      <div className="g-head">
        <b className={['Faster', 'Above cap'].includes(status) ? 'hot' : ''}>{status}</b>
        <span>{heading}</span>
      </div>
      {!!(target || cap) && (
        <>
          <div className="g-bar">
            <div style={{ left: target ? '33.33%' : '0%', width: target ? '33.34%' : '67%' }} />
            {pos != null && <i style={{ left: pos * 100 + '%' }} />}
          </div>
          {!compact && (
            <div className="g-scale">
              <span>{target ? times(target + 3 * span) : 'Lower'}</span>
              <b>{target ? times(target) : ''}</b>
              <span>{target ? times(target - 3 * span) : 'Higher'}</span>
            </div>
          )}
        </>
      )}
    </div>
  );
}
export function Hud({
  pending,
  recover,
  mi,
  route,
  close,
  finish,
}: {
  pending: Pending;
  recover: boolean;
  mi: boolean;
  route: Route | null;
  close: () => void;
  finish: (r: RunStatus, laps: Lap[]) => void;
}) {
  const { session, card } = pending;
  const live =
    android &&
    (card.workout.status === 'manual' || (!!pending.slot && card.workout.status === 'approved'));
  const { steps, wire } = useMemo(() => dose(card), [card]);
  const [light, day] = useSaved('daylight', false),
    [view, tab] = useState(0),
    [hero, swap] = useState(0);
  const [drawer, show] = useState<'Steps' | 'Setup' | null>(null);
  const [streets, permit] = useSaved('streets', false);
  const [locked, lock] = useState(false);
  const [started, start] = useState(false),
    [failed, fail] = useState(false),
    [error, warn] = useState(''),
    [busy, wait] = useState(false);
  const [devices, list] = useState<Device[]>([]),
    [belt, select] = useState('');
  const [s, set] = useState(() => preview(steps, 0, 0));
  const [measure] = useState(paceWindow);
  const [recent, paceSample] = useState<number | null>(null);
  const [fixes, update] = useState<Fix[]>([]),
    [laps, history] = useState<Lap[]>([]);
  const [accuracy, gps] = useState<number | null>(null),
    [cadence, rate] = useState<number | null>(null),
    [uncertain, markGap] = useState(false);
  const [targetText, inputPace] = useState(pending.target ? clock(pending.target * scale(mi)) : '');
  const [hrText, inputHR] = useState(pending.hrCap ? String(pending.hrCap) : '');
  const [toast, cue] = useState('');

  const previewIndex = useRef(0);
  useEffect(() => {
    if (live || !started || f.index <= previewIndex.current) return;
    const i = previewIndex.current;
    previewIndex.current = f.index;
    const done: Lap[] = [];
    let at = f.activeMs - (steps[f.index]?.seconds ? steps[f.index].seconds! * 1000 - f.remaining : 0);
    for (let j = f.index - 1; j >= i; j--) {
      done.unshift({ index: j, manual: false, activeMs: at, mm: 0, uncertain: true, bpm: null });
      at = Math.max(0, at - (steps[j].seconds ?? 0) * 1000);
    }
    history((old) => [...old, ...done]);
  }, [s.frame.index, started, live]);
  const [keepScreen, keep] = useSaved('stayAwake', true);
  const offset = useRef(0),
    last = useRef(0),
    touch = useRef<number[] | null>(null);
  const m = recording(s, steps),
    f = s.frame;
  const target = paceSeconds(targetText),
    hrCap = Number(hrText) || null;
  const invalid =
    (!!targetText && !target) ||
    (!!hrText && (!hrCap || !Number.isInteger(hrCap) || hrCap < 40 || hrCap > 245));
  const beltLabel = devices.find((d) => d.address === belt)?.name || pending.beltLabel;
  const ready = started && (!live || s.session === session);
  const startSession = async () => {
    if (busy || invalid) return;
    wait(true);
    warn('');
    try {
      if (live) {
        store('pending', {
          ...pending,
          beltLabel,
          target: target ? target / scale(mi) : undefined,
          hrCap: hrCap ?? undefined,
        });
        await native.start({ session, wire, belt, recover: recover || failed });
      }
      last.current = performance.now();
      start(true);
      fail(false);
    } catch (e) {
      warn((e as Error).message);
      if (!recover && !failed && live) store('pending', null);
    } finally {
      wait(false);
    }
  };
  useEffect(() => {
    if (!started || s.stopped) return;
    if (!live) {
      if (s.paused) return;
      const timer = setInterval(() => {
        const now = performance.now(),
          dt = Math.floor(now - last.current);
        last.current += dt;
        set((old) => tick(steps, old, dt));
      }, 200);
      return () => clearInterval(timer);
    }
    let cancelled = false,
      handle = 0,
      misses = 0;
    async function read() {
      try {
        const result = await native.read({ session, offset: offset.current });
        if (cancelled) return;
        const status = result.status;
        if (status && status.session === session) {
          paceSample(measure(status));
          misses = 0;
          if (result.points?.length) {
            offset.current += result.points.length;
            update((prev) => prev.concat(result.points!));
          }
          gps(result.accuracy ?? null);
          rate(result.cadence ?? null);
          markGap(!!result.uncertainLap);
          if (result.laps) history(result.laps);
          if (status.stopped && offset.current < (result.pointCount ?? 0) && result.points?.length) {
            handle = window.setTimeout(read, 0);
            return;
          }
          set(status);
        } else if (++misses >= 20)
          throw Error(result.issue || 'Session unavailable. Reopen your saved run.');
        if (result.issue?.startsWith('Recording interrupted')) throw Error(result.issue);
        warn(result.issue || '');
        if (!status?.stopped) handle = window.setTimeout(read, 500);
      } catch (e) {
        if (!cancelled) {
          warn((e as Error).message);
          fail(true);
          start(false);
          lock(false);
        }
      }
    }
    read();
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [started, s.paused, s.stopped, live, session]);
  useEffect(() => {
    if (!live || !started || s.stopped || !keepScreen) return;
    native.awake({ enabled: true }).catch(() => {});
    return () => {
      native.awake({ enabled: false }).catch(() => {});
    };
  }, [live, started, s.stopped, keepScreen]);
  const priorIndex = useRef(0);
  useEffect(() => {
    if (s.stopped) {
      lock(false);
      show(null);
    }
    if (f.index !== priorIndex.current && ready) {
      priorIndex.current = f.index;
      if (m.current) cue(label(m.current) + ' · ' + stepAmount(m.current, mi));
    }
  }, [f.index, s.stopped, ready]);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => cue(''), 2800);
    return () => clearTimeout(id);
  }, [toast]);
  const endStep = f.index === steps.length - 1;
  async function command(action: RunCommand | 'mark') {
    if (busy || locked || !ready) return;
    if (live) {
      wait(true);
      try {
        await native.command({ action, session });
      } catch (e) {
        warn((e as Error).message);
      } finally {
        setTimeout(() => wait(false), 650);
      }
    } else {
      if (action === 'lap') set(preview(steps, f.index + 1, f.activeMs));
      else if (action === 'mark')
        history((old) => [
          ...old,
          { index: f.index, manual: true, mm: 0, activeMs: f.activeMs, uncertain: true, bpm: null },
        ]);
      else if (action === 'stop') {
        close();
        return;
      } else set({ ...s, paused: action === 'pause' });
      last.current = performance.now();
    }
    if (action === 'mark') cue('Lap marked');
  }
  const course = useMemo(() => profile(route), [route]);
  const fresh = accuracy != null && accuracy > 0 && !s.paused && !s.stopped;
  const matched = useMemo(
    () => (course && fixes.length && fresh ? course.match(fixes.at(-1)!, m.metres) : null),
    [course, fixes, fresh, m.metres],
  );
  const effective = !!m.current && m.current.phase === 'work' && m.current.target !== 'float';
  const onPace = effective ? target : null;
  const grade = matched?.grade ?? null;
  const raw = s.stopped ? (f.mm && !s.unknownMs && !s.estimatedMm ? f.activeMs / f.mm : null) : recent;
  const gap = effective && fresh ? adjustedPace(raw, grade) : null;
  const formatPace = (value: number | null) => (value ? clock(value * scale(mi)) : '—');
  const pace = formatPace(gap ?? raw),
    paceLabel = s.stopped ? 'Avg pace' : gap ? 'Est. GAP' : 'Current pace';
  const current = steps[f.index];
  const remaining = m.remaining?.value ?? 0;
  const amount =
    m.remaining?.unit === 'metres'
      ? remaining >= 1600
        ? distance(remaining, mi)
        : Math.ceil(remaining) + ' m'
      : clock(Math.ceil(remaining));
  const progress = f.done
    ? 100
    : 100 * clamp(1 - remaining / (current?.seconds ?? current?.metres ?? 1));
  const repTargets = card.workout.blocks.flatMap((b) =>
    'repeat' in b && b.repeat > 1 ? [b.work.target] : [],
  );
  const reps = steps.flatMap((t, i) => (t.phase === 'work' && repTargets.includes(t.target) ? [i] : []));
  const rep = reps.indexOf(f.index);
  const phase = current ? label(current) : 'Finished';
  const phaseTitle = (rep >= 0 ? 'Rep ' + (rep + 1) + '/' + reps.length + ' · ' : '') + phase;
  const next = m.next ? label(m.next) + ' ' + stepAmount(m.next, mi) : 'Finish';
  const effort =
    current?.target === 'easy' ? 'Conversational' : current?.target === 'open' ? 'Open effort' : phase;
  const covered = live && ready ? (m.metres / scale(mi)).toFixed(2) : '—';
  const elapsed = clock(m.activeSeconds);
  const activeLap: Lap = {
    index: f.index,
    manual: false,
    activeMs: f.activeMs,
    mm: f.mm,
    bpm: s.heartBpm,
    uncertain,
  };
  const lap = splitTime(activeLap, laps.at(-1));
  const lastLap =
    s.stopped && lap.seconds === 0 && laps.length ? splitTime(laps[laps.length - 1], laps.at(-2)) : lap;
  const lapPace = formatPace(lastLap.pace),
    lapText =
      'Lap ' +
      (laps.length + (lap === lastLap ? 1 : 0)) +
      ' · ' +
      distance(lastLap.metres, mi) +
      ' @ ' +
      lapPace;
  const remainingLabel = steps.length === 1 ? 'Run left' : 'Step left';
  const primary = hero === 0 && !raw ? 1 : hero;
  const useLap =
    primary === 1 && !raw && live && ready && !s.stopped && !s.paused && hero === 0 && lap.pace !== null;
  const heroMetric = useLap
    ? ['Lap pace /' + unit(mi), lapPace, 'Waiting for steady GPS']
    : primary === 0
      ? [
          paceLabel + ' /' + unit(mi),
          pace,
          gap
            ? 'Raw ' + formatPace(raw) + ' · Grade ' + pct(grade!)
            : s.paused
              ? 'Paused'
              : raw
                ? 'Lap average ' + lapPace
                : live
                  ? 'Waiting for steady GPS'
                  : 'Preview · no sensor data',
        ]
      : primary === 1
        ? [
            s.stopped ? 'Active time' : remainingLabel,
            s.stopped ? elapsed : amount,
            s.stopped
              ? f.done
                ? 'Session complete'
                : 'Ended early'
              : started
                ? phaseTitle
                : card.title,
          ]
        : ['Distance · ' + unit(mi), covered, 'Lap pace ' + lapPace + ' /' + unit(mi)];
  const gauge = (
    <Gauge
      target={onPace}
      raw={raw}
      hr={s.heartBpm}
      cap={hrCap}
      effort={effort}
      mi={mi}
      compact={view === 1}
    />
  );
  const hr = s.heartBpm == null ? '—' : String(s.heartBpm);
  const limit = hrCap && s.heartBpm && s.heartBpm > hrCap;
  const frame = 'run-live mono' + (light ? ' light' : '') + (view === 1 ? ' map-mode' : '');
  const setup = !started && live;
  const previous = laps
    .map((end, i) => ({ end, metrics: splitTime(end, laps[i - 1]), n: i + 1 }))
    .reverse();
  if (!f.done && (!s.stopped || lap.seconds > 0))
    previous.unshift({ end: activeLap, metrics: lap, n: laps.length + 1 });
  return (
    <section className={frame} aria-label="Run console">
      <header className="run-top">
        <div className="instruments">
          <span>
            <i className={fresh ? 'signal good' : 'signal'} />
            {!live
              ? 'Preview'
              : s.stopped
                ? 'Saved locally'
                : s.paused
                  ? 'Paused'
                  : fresh
                    ? 'GPS ±' + Math.ceil(accuracy!) + ' m'
                    : started
                      ? 'GPS search'
                      : 'GPS'}
          </span>
          {live && (
            <span className="sensor-text">
              <i className={'signal ' + (s.heartBpm ? 'reading' : '')} />
              {beltLabel ?? 'HR'} · {hr}
              {s.heartBpm ? ' bpm' : ''}
            </span>
          )}
        </div>
        {setup && <button onClick={() => show('Setup')}>Setup</button>}
        <button onClick={() => show('Steps')}>Steps</button>
        <button aria-label={light ? 'OLED' : 'Daylight'} onClick={() => day(!light)}>
          {light ? '☾' : '☀'}
        </button>
      </header>
      <div className="run-tabs">
        {views.map((name, i) => (
          <button key={name} aria-pressed={view === i} onClick={() => tab(i)}>
            {name}
          </button>
        ))}
      </div>
      {error && (
        <div role="alert" className="run-error">
          {error}
        </div>
      )}
      {toast && !s.stopped && (
        <div role="status" className="run-toast">
          {toast}
        </div>
      )}
      <div
        className="run-body"
        onTouchStart={(e) => {
          const t = e.touches[0];
          touch.current = e.touches.length === 1 ? [t.clientX, t.clientY] : null;
        }}
        onTouchEnd={(e) => {
          if (!touch.current || locked) return;
          const t = e.changedTouches[0],
            dx = t.clientX - touch.current[0],
            dy = t.clientY - touch.current[1];
          if (Math.abs(dx) > 65 && Math.abs(dx) > 2 * Math.abs(dy))
            tab(clamp(view + (dx < 0 ? 1 : -1), 0, 2));
          touch.current = null;
        }}
      >
        {view !== 2 && (
          <div className="run-ribbon">
            <div>
              <b>
                <i className={effective ? 'fast' : ''} />
                {s.stopped ? 'Summary' : s.paused ? 'Paused · ' + phaseTitle : phaseTitle}
              </b>
              {pending.track && view === 1 && (
                <small>
                  Track {pending.track} · {card.focus}
                </small>
              )}
            </div>
            <div>
              <strong>{s.stopped ? elapsed : amount}</strong>
              <small>{s.stopped ? 'Active' : 'remaining'}</small>
              <span>{s.stopped ? (f.done ? 'Completed' : 'Ended early') : 'Next · ' + next}</span>
            </div>
            <div className="run-progress">
              <i style={{ width: progress + '%' }} />
            </div>
          </div>
        )}
        {view === 0 ? (
          <>
            {gauge}
            <button
              className="run-hero"
              aria-label="Swap primary metric"
              onClick={() => swap(useLap ? 1 : (primary + 1) % 3)}
            >
              <small>
                {heroMetric[0]} <em>Tap to swap</em>
              </small>
              <strong style={{ '--digits': Math.max(4, heroMetric[1].length) } as React.CSSProperties}>
                {heroMetric[1]}
              </strong>
              <span>{heroMetric[2]}</span>
            </button>
            <div className="run-grid">
              <Metric name={remainingLabel} value={amount} />
              <Metric name="Distance" value={covered} unit={unit(mi)} />
              <Metric
                name="Heart rate"
                value={hr}
                unit="bpm"
                sub={limit ? 'Above cap' : hrCap ? 'Cap ' + hrCap : ''}
              />
              <Metric name="Lap pace" value={lapPace} unit={'/' + unit(mi)} />
              <Metric name="Total time" value={elapsed} />
              <Metric name="Cadence" value={cadence ? String(cadence) : '—'} unit="spm" />
            </div>
          </>
        ) : view === 1 ? (
          <>
            <div className="map-pace">
              <strong>{pace}</strong> /{unit(mi)}
              <small>
                {paceLabel}
                {grade != null ? ' · ' + pct(grade) : ''}
              </small>
            </div>
            {gauge}
            <div className="run-grid">
              <Metric name="Distance" value={covered} unit={unit(mi)} />
              <Metric name="Elapsed" value={elapsed} />
              <Metric name="Heart rate" value={hr} unit="bpm" />
            </div>
            <RunMap
              route={route}
              fixes={fixes}
              profile={course}
              matched={matched}
              mi={mi}
              live={live}
              streets={live && streets}
              fresh={fresh}
              light={light}
            />
            <div className="lap-strip">
              <span>{lapText}</span>
              <span>{cadence ?? '—'} spm</span>
            </div>
          </>
        ) : (
          <div className="run-splits">
            <div className="split-row split-head">
              <span>Lap / step</span>
              <span>Time</span>
              <span>Pace</span>
              <span>Δ tgt</span>
              <span>HR</span>
            </div>
            {previous.map(({ end, n, metrics }) => {
              const active = end === activeLap && !s.stopped;
              const seconds =
                metrics.pace &&
                target &&
                steps[end.index]?.phase === 'work' &&
                steps[end.index].target !== 'float'
                  ? Math.round(metrics.pace * scale(mi) - target)
                  : null;
              return (
                <div key={n} className={'split-row ' + (active ? 'now' : '')}>
                  <span>
                    {active ? 'Now' : n} · {label(steps[end.index])}
                    <small>
                      {distance(metrics.metres, mi)}
                      {end.manual ? ' · manual' : ''}
                    </small>
                  </span>
                  <span>{clock(metrics.seconds)}</span>
                  <span>{formatPace(metrics.pace)}</span>
                  <span>{seconds == null ? '—' : (seconds > 0 ? '+' : '') + seconds + 's'}</span>
                  <span>{end.bpm ?? '—'}</span>
                </div>
              );
            })}
            <p>Average pace /{unit(mi)} · HR at lap end</p>
          </div>
        )}
      </div>
      {s.stopped ? (
        <div className="run-finish">
          <span>
            {live ? 'Recorded on this device' : 'Preview complete'}
            {live && s.unknownMs ? ' · ' + clock(s.unknownMs / 1000) + ' GPS gap' : ''}
          </span>
          <button
            onClick={() =>
              live ? finish(s, !f.done && lap.seconds > 0 ? [...laps, activeLap] : laps) : close()
            }
          >
            {live ? 'Save to Progress' : 'Close preview'}
          </button>
        </div>
      ) : (
        <footer className="run-controls">
          {!started ? (
            <>
              <div className="run-hint">
                {live ? 'Local GPS · Setup for belt, targets & streets' : 'Preview · Lap advances steps'}
              </div>
              <div>
                <button disabled={busy} onClick={close}>
                  Back
                </button>
                <button disabled={busy || invalid} className="run-primary" onClick={startSession}>
                  {live
                    ? recover || failed
                      ? 'Reopen recording'
                      : 'Start outdoor run'
                    : 'Start preview'}
                </button>
              </div>
            </>
          ) : locked ? (
            <div>
              <Hold name="Hold 2s to unlock" duration={2000} action={() => lock(false)} />
            </div>
          ) : s.paused ? (
            <div>
              <button className="resume" disabled={busy || !ready} onClick={() => command('resume')}>
                Resume
              </button>
              <Hold
                duration={1200}
                name="Hold to end"
                disabled={busy || !ready}
                action={() => command('stop')}
              />
            </div>
          ) : (
            <>
              <div>
                <button
                  disabled={busy || !ready}
                  onClick={() => command(endStep && live ? 'mark' : 'lap')}
                >
                  {endStep && live ? '+ Lap ' + (laps.length + 1) : 'Lap / Next'}
                </button>
                <button
                  className="run-primary"
                  disabled={busy || !ready}
                  onClick={() => command('pause')}
                >
                  {ready ? 'Ⅱ Pause run' : 'Opening…'}
                </button>
              </div>
              <Hold
                duration={2000}
                name="Hold 2s to lock · Swipe for splits"
                action={() => lock(true)}
              />
            </>
          )}
        </footer>
      )}
      {locked && <div className="run-shield" aria-label="Touch locked" />}
      {drawer && (
        <div
          className="run-backdrop"
          onClick={() => {
            if (!invalid || drawer !== 'Setup') show(null);
          }}
        >
          <section
            className="run-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={drawer}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sheet-title">
              <b>{drawer === 'Steps' ? card.title : 'Run setup'}</b>
              <button onClick={() => show(null)} disabled={drawer === 'Setup' && invalid}>
                Close
              </button>
            </div>
            {drawer === 'Steps' ? (
              <>
                <p>
                  {total(card, mi)} · {card.detail}
                </p>
                <Chart card={card} index={f.index} remaining={remaining} />
                <ol>
                  {steps.map((t, i) => (
                    <li key={i} className={f.index === i ? 'now' : i < f.index ? 'past' : ''}>
                      <span>{i < f.index ? '✓' : i === f.index ? 'Now' : i + 1}</span>
                      <b>{label(t)}</b>
                      <span>{stepAmount(t, mi)}</span>
                    </li>
                  ))}
                </ol>
              </>
            ) : (
              <>
                <p>
                  GPS and splits stay on this phone. Motion permission enables cadence on supported
                  devices.
                </p>
                <button
                  onClick={async () => {
                    try {
                      const r = await native.belts();
                      list(r.devices);
                      warn(r.devices.length ? '' : 'Pair the belt in Bluetooth settings first.');
                    } catch (e) {
                      warn((e as Error).message);
                    }
                  }}
                >
                  Find paired heart rate sensor
                </button>
                {error && <p>{error}</p>}
                {!!devices.length && (
                  <select
                    aria-label="Heart rate sensor"
                    value={belt}
                    onChange={(e) => select(e.target.value)}
                  >
                    <option value="">No sensor</option>
                    {devices.map((d) => (
                      <option key={d.address} value={d.address}>
                        {d.name || d.address}
                      </option>
                    ))}
                  </select>
                )}
                <label>
                  Work pace /{unit(mi)}
                  <input
                    placeholder="m:ss"
                    inputMode="text"
                    value={targetText}
                    onChange={(e) => inputPace(e.target.value)}
                  />
                </label>
                <label>
                  HR cap (bpm)
                  <input
                    type="number"
                    placeholder="Off"
                    value={hrText}
                    onChange={(e) => inputHR(e.target.value)}
                  />
                </label>
                {invalid && <p>Use m:ss for pace and a whole number for HR, or leave blank.</p>}
                <p>
                  Optional. Compare measured pace with your target ±{mi ? 8 : 5} s/{unit(mi)}. GPX
                  grade-adjusted pace is an estimate. The HR cap is a visual reminder.
                </p>
                <label>
                  Keep display awake
                  <input type="checkbox" checked={keepScreen} onChange={(e) => keep(e.target.checked)} />
                </label>
                <label>
                  Street map
                  <input type="checkbox" checked={streets} onChange={(e) => permit(e.target.checked)} />
                </label>
                <p>
                  Street tiles share the viewed area and your IP address with OpenStreetMap. Leave off
                  for a local trace only.
                </p>
              </>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
