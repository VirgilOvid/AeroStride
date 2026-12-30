import { useEffect, useRef, useState } from 'react';
import { paceWindow, recording, RunStatus, RunCommand } from '../core/index';
import { dose, clock, scale, unit } from './model';
import { Chart, Switch, CTA } from './widgets';
import { MapView, Trace, Route, Fix } from './routes';
import { native, android, Pending, tick, preview, Device } from './recorder';
import { store } from './storage';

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
  finish: (r: RunStatus) => void;
}) {
  const { session, card } = pending;
  const live =
    android &&
    (card.workout.status === 'manual' || (!!pending.slot && card.workout.status === 'approved'));
  const { steps, wire } = dose(card);
  const [light, day] = useState(false),
    [view, tab] = useState('Interval');
  const [started, start] = useState(false),
    [error, warn] = useState(''),
    [busy, wait] = useState(false);
  const [devices, list] = useState<Device[]>([]),
    [belt, select] = useState('');
  const [s, set] = useState(() => preview(steps, 0, 0));
  const [measure] = useState(paceWindow);
  const [recent, paceSample] = useState<number | null>(null);
  const [fixes, update] = useState<Fix[]>([]);
  const offset = useRef(0),
    last = useRef(0);
  const m = recording(s, steps),
    f = s.frame;
  const [confirm, end] = useState(false);
  const [failed, fail] = useState(false);
  const startSession = async () => {
    if (busy) return;
    wait(true);
    warn('');
    try {
      if (live) {
        store('pending', pending);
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
        if (result.status) {
          paceSample(measure(result.status));
          set(result.status);
          misses = 0;
          if (result.points?.length) {
            offset.current += result.points.length;
            update((prev) => prev.concat(result.points!));
          }
        }
        if ((!result.status && ++misses >= 20) || result.issue?.startsWith('Recording interrupted'))
          throw Error(result.issue || 'Session unavailable. Try reopening the saved run.');
        warn(result.issue || '');
        if (!result.status?.stopped) handle = window.setTimeout(read, 500);
      } catch (e) {
        if (!cancelled) {
          warn((e as Error).message);
          fail(true);
          start(false);
        }
      }
    }
    read();
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [started, s.paused, s.stopped, live, session]);
  async function command(action: RunCommand) {
    if (busy) return;
    if (live) {
      wait(true);
      try {
        await native.command({ action, session });
      } catch (e) {
        warn((e as Error).message);
      } finally {
        setTimeout(() => wait(false), 600);
      }
    } else {
      if (action === 'lap') set(preview(steps, f.index + 1, f.activeMs));
      else if (action === 'stop') {
        close();
        return;
      } else set({ ...s, paused: action === 'pause' });
      last.current = performance.now();
    }
    end(false);
  }
  const pace =
    recent !== null
      ? clock(recent * scale(mi))
      : s.stopped && f.mm > 0 && !s.estimatedMm && !s.unknownMs
        ? clock((f.activeMs / f.mm) * scale(mi))
        : null;
  const amount =
    m.remaining?.unit === 'metres'
      ? Math.ceil(m.remaining.value) + ' m'
      : clock(Math.ceil(m.remaining?.value ?? 0));
  // A change in effort within a continuous run is not a new repetition.
  const repeatTargets = card.workout.blocks.flatMap((b) =>
    'repeat' in b && b.repeat > 1 ? [b.work.target] : [],
  );
  const reps = steps.flatMap((s, i) =>
    s.phase === 'work' && repeatTargets.includes(s.target) ? [i] : [],
  );
  const phase = reps.includes(f.index)
    ? 'Rep ' + (reps.indexOf(f.index) + 1) + ' of ' + reps.length
    : m.current?.phase === 'work'
      ? m.current.target.replaceAll('-', ' ')
      : m.current?.phase;
  const ready = started && (!live || s.session === session);
  return (
    <section className={'hud-overlay open ' + (light ? 'daylight' : '')} aria-label="Run console">
      <div className="hud-top hud-border">
        <div>
          <div className="hud-phase-title mono">
            {s.stopped ? 'Summary' : s.paused ? 'Paused' : phase} · {live ? 'Outdoor' : 'Preview'}
          </div>
          <small>{card.title}</small>
        </div>
        <button className="btn-flat hud-surface" onClick={() => day(!light)}>
          {light ? '☾ OLED' : '☀ Daylight'}
        </button>
        {!s.stopped && (
          <button className="btn-flat hud-surface" onClick={() => (started ? end(!confirm) : close())}>
            {started ? 'End' : 'Back'}
          </button>
        )}
      </div>
      <div className="panel line">
        <Switch items={['Interval', 'Map + Climb']} value={view} change={tab} />
        <small className="mono">{ready ? clock(m.activeSeconds) : live ? 'GPS' : 'Simulation'}</small>
      </div>
      {error && (
        <p className="panel" role="alert">
          {error}
        </p>
      )}
      <div className="hud-scroll">
        {view === 'Interval' ? (
          <>
            <Chart card={card} index={f.index} remaining={f.remaining / 1000} />
            <center className="mono">
              <small>
                {pace
                  ? (s.stopped ? 'AVG' : 'RECENT') + ' PACE (/' + unit(mi).toUpperCase() + ')'
                  : s.stopped
                    ? 'ACTIVE TIME'
                    : 'STEP REMAINING'}
              </small>
              <div className="hud-hero-pace">
                {pace ?? (s.stopped ? clock(m.activeSeconds) : amount)}
              </div>
              <small>
                {s.stopped
                  ? f.done
                    ? 'All steps ended'
                    : 'Ended early'
                  : live
                    ? s.unknownMs && !pace
                      ? 'GPS gaps · pace unavailable'
                      : m.current?.target
                    : 'Preview · use Lap for distance steps'}
              </small>
            </center>
            <div className="line mono">
              <small>
                STEP {Math.min(f.index + 1, steps.length)} / {steps.length}
              </small>
              <small>
                {m.next ? 'NEXT · ' + m.next.phase.toUpperCase() : s.stopped ? 'END' : 'FINAL STEP'}
              </small>
            </div>
            <div className="pace-gauge-track">
              <div
                className="fill"
                style={{
                  width:
                    100 *
                      (f.done
                        ? 1
                        : 1 - f.remaining / 1000 / (m.current?.seconds ?? m.current?.metres ?? 1)) +
                    '%',
                }}
              />
            </div>
            <div className="hud-footer-3 hud-border">
              {[
                pace ? ['STEP LEFT', amount] : ['ACTIVE TIME', clock(m.activeSeconds)],
                ['HEART RATE', s.heartBpm ?? '—'],
                [
                  'DIST (' + unit(mi).toUpperCase() + ')',
                  ready && live ? (m.metres / scale(mi)).toFixed(2) : '—',
                ],
              ].map(([k, v]) => (
                <div key={k} className="hud-footer-cell hud-border mono">
                  <small>{k}</small>
                  <h2>{v}</h2>
                </div>
              ))}
            </div>
            {!s.stopped && (started || !live) && (
              <div className="upcoming">
                <small className="mono">WORKOUT SEQUENCE</small>
                {steps.slice(f.index, f.index + 4).map((step, i) => (
                  <div key={f.index + i} className="line">
                    <span className="mono">
                      {i === 0 ? 'NOW' : String(f.index + i + 1).padStart(2, '0')}
                    </span>
                    <b>
                      {step.phase === 'work'
                        ? step.target === 'open'
                          ? 'Run'
                          : step.target
                        : step.phase}
                    </b>
                    <span className="mono">
                      {step.seconds !== undefined ? clock(step.seconds) : step.metres + ' m'}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {s.stopped && live && (
              <p>
                {s.unknownMs ? clock(s.unknownMs / 1000) + ' without measured distance. ' : ''}Session
                saved locally. Add the summary to Progress to review it later.
              </p>
            )}
            {!started && live && (
              <>
                <p>
                  Outdoor recording saves a private GPS trace on this phone. A paired heart rate sensor
                  is optional.
                </p>
                <button
                  className="btn-flat hud-surface"
                  onClick={async () => {
                    try {
                      const d = await native.belts();
                      list(d.devices);
                      warn(d.devices.length ? '' : 'Pair a sensor in Bluetooth settings first.');
                    } catch (e) {
                      warn((e as Error).message);
                    }
                  }}
                >
                  Find paired heart rate sensor
                </button>
                {!!devices.length && (
                  <select className="plan-select" value={belt} onChange={(e) => select(e.target.value)}>
                    <option value="">No sensor</option>
                    {devices.map((d) => (
                      <option key={d.address} value={d.address}>
                        {d.name || d.address}
                      </option>
                    ))}
                  </select>
                )}
              </>
            )}
          </>
        ) : (
          <>
            {live && started && (
              <>
                <b>Recorded trace</b>
                <Trace points={fixes} />
              </>
            )}
            {route ? (
              <>
                <b>
                  {route.name} · {route.source === 'gpx' ? 'Imported' : 'Illustration'}
                </b>
                <MapView route={route} />
                <p>{route.gainM === null ? 'Elevation unknown' : route.gainM + ' m planned gain'}</p>
              </>
            ) : (
              <p>No planned route attached.</p>
            )}
          </>
        )}
      </div>
      <div className="panel stack">
        {confirm && !s.stopped ? (
          <>
            <b>End this {live ? 'run' : 'preview'}?</b>
            <div className="line">
              <button className="btn-flat" onClick={() => end(false)}>
                Cancel
              </button>
              <button className="btn-flat" disabled={busy || !ready} onClick={() => command('stop')}>
                End now
              </button>
            </div>
          </>
        ) : s.stopped ? (
          <CTA
            text={live ? 'Save to Progress' : 'Close preview'}
            onClick={() => (live ? finish(s) : close())}
          />
        ) : !started ? (
          <CTA
            disabled={busy}
            text={
              live ? (recover || failed ? 'Reopen recording' : 'Start outdoor run') : 'Start preview'
            }
            onClick={startSession}
          />
        ) : (
          <div className="line">
            <CTA
              disabled={busy || !ready}
              text={!ready ? 'Opening…' : s.paused ? 'Resume' : 'Pause'}
              onClick={() => command(s.paused ? 'resume' : 'pause')}
            />
            <button
              disabled={busy || !ready || s.paused}
              className="btn-flat hud-surface lap"
              onClick={() => command('lap')}
            >
              Lap
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
