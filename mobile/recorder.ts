import { Capacitor, registerPlugin } from '@capacitor/core';
import type { RunCommand, RunStatus, Step } from '../core/index';
import type { Fix } from './routes';
import type { Lap } from '../core/telemetry';
import type { Card } from './model';
export type Pending = {
  session: string;
  day: string;
  card: Card;
  slot?: string;
  track?: number;
  target?: number;
  hrCap?: number;
  beltLabel?: string;
};
export const android = Capacitor.getPlatform() === 'android';
export type Device = { name?: string; address: string };
export const native = registerPlugin<{
  start(input: { session: string; wire: string; recover: boolean; belt: string }): Promise<void>;
  read(input: {
    session: string;
    offset: number;
  }): Promise<{
    status?: RunStatus;
    issue?: string;
    points?: Fix[];
    pointCount?: number;
    laps?: Lap[];
    uncertainLap?: boolean;
    accuracy?: number | null;
    cadence?: number | null;
  }>;
  command(input: { session: string; action: RunCommand | 'mark' }): Promise<void>;
  awake(input: { enabled: boolean }): Promise<void>;
  belts(): Promise<{ devices: Device[] }>;
}>('StrideRecorder');

// Browser-only display rehearsal. No sensor values, distance or history are generated.
export function preview(steps: Step[], index: number, activeMs: number, left?: number): RunStatus {
  const step = steps[index];
  return {
    session: 'preview',
    revision: 0,
    paused: false,
    stopped: !step,
    unknownMs: activeMs,
    estimatedMm: 0,
    heartBpm: null,
    frame: {
      index,
      activeMs,
      mm: 0,
      remaining: left ?? (step ? (step.seconds ?? step.metres!) * 1000 : 0),
      unit: !step ? '' : step.seconds ? 'ms' : 'mm',
      done: !step,
    },
  };
}
export function tick(steps: Step[], s: RunStatus, delta: number) {
  let { index, activeMs, remaining } = s.frame;
  while (delta > 0 && steps[index]) {
    if (!steps[index].seconds) {
      activeMs += delta;
      break;
    }
    const spent = Math.min(remaining, delta);
    delta -= spent;
    activeMs += spent;
    remaining -= spent;
    if (!remaining) remaining = preview(steps, ++index, activeMs).frame.remaining;
  }
  return preview(steps, index, activeMs, remaining);
}
