import type { Step } from './workouts.ts';
import type { Activity } from './progress.ts';
import { epoch } from './intake.ts';

/** JSON form of Android RunLog.Status. An index always refers to the expanded steps. */
export type RunStatus = {
  session: string;
  revision: number;
  paused: boolean;
  stopped: boolean;
  frame: {
    index: number;
    activeMs: number;
    mm: number;
    remaining: number;
    unit: 'ms' | 'mm' | '';
    done: boolean;
  };
  unknownMs: number;
  estimatedMm: number;
  heartBpm: number | null;
};
export type RunCommand = 'pause' | 'resume' | 'lap' | 'stop';

export function recording(status: RunStatus, steps: readonly Step[]) {
  const f = status.frame;
  const current = steps[f.index] ?? null;
  if (
    !Number.isInteger(f.index) ||
    f.index < 0 ||
    f.index > steps.length ||
    (f.done
      ? current !== null || !status.stopped || f.unit !== ''
      : !current || f.unit !== ('seconds' in current ? 'ms' : 'mm'))
  )
    throw Error('workout mismatch');
  const state = status.stopped
    ? f.done
      ? 'finished'
      : 'ended-early'
    : status.paused
      ? 'paused'
      : 'active';
  const commands: RunCommand[] = status.stopped
    ? []
    : status.paused
      ? ['resume', 'stop']
      : ['pause', 'lap', 'stop'];
  return {
    session: status.session,
    revision: status.revision,
    state,
    commands,
    current,
    next: steps[f.index + 1] ?? null,
    stepNumber: current ? f.index + 1 : null,
    stepCount: steps.length,
    remaining: current
      ? { value: f.remaining / 1000, unit: f.unit === 'mm' ? 'metres' : 'seconds' }
      : null,
    activeSeconds: f.activeMs / 1000,
    metres: f.mm / 1000,
    heartBpm: status.heartBpm,
    estimatedMetres: status.estimatedMm / 1000,
    unmeasuredSeconds: status.unknownMs / 1000,
  } as const;
}

/** Keep the recorder UUID on every retry. A distinct optional slot links to the calendar. */
export function activity(status: RunStatus, day: string, slot?: string): Activity {
  epoch(day);
  if (!status.stopped || !status.session || status.frame.activeMs <= 0) throw Error('no saved activity');
  return {
    id: status.session,
    sport: 'run',
    day,
    metres: status.frame.mm / 1000,
    activeMs: status.frame.activeMs,
    unknownMs: status.unknownMs,
    estimatedMm: status.estimatedMm,
    finished: status.frame.done,
    sessionId: slot,
  };
}

/** Rolling pace from accepted consecutive observations. Each gap starts a new window. */
export function paceWindow() {
  type Sample = { time: number; mm: number };
  let samples: Sample[] = [];
  let previous: RunStatus | undefined;
  return (status: RunStatus) => {
    const { activeMs: time, mm } = status.frame;
    if (
      !previous ||
      previous.session !== status.session ||
      previous.paused ||
      status.paused ||
      status.unknownMs !== previous.unknownMs ||
      status.estimatedMm !== previous.estimatedMm ||
      time < previous.frame.activeMs ||
      time - previous.frame.activeMs > 5000 ||
      mm < previous.frame.mm
    )
      samples = [];
    previous = status;
    if (status.paused) return null;
    if (samples.at(-1)?.time !== time) samples.push({ time, mm });
    while (samples.length > 1 && time - samples[1].time >= 20000) samples.shift();
    const elapsed = time - samples[0].time,
      distance = mm - samples[0].mm;
    return elapsed >= 10000 && distance >= 10000 ? elapsed / distance : null; // seconds per metre
  };
}
