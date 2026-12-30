import { epoch } from './intake.ts';
import type { Activity } from './progress.ts';

export type Imported = Activity & { source: 'Intervals.icu' | 'TCX'; start?: number };
export function runningHistory(
  data: unknown,
  today: string,
  source: Imported['source'] = 'Intervals.icu',
): Imported[] {
  if (!Array.isArray(data)) throw Error('Expected a list of activities.');
  const now = epoch(today),
    runs = new Map<string, Imported>();
  for (const item of data) {
    if (
      !['Run', 'TrailRun', 'VirtualRun', 'TreadmillRun'].includes(item?.type) ||
      item?.source?.toString().toUpperCase() === 'STRAVA'
    )
      continue;
    const day = String(item.start_date_local ?? '').slice(0, 10);
    let age;
    try {
      age = now - epoch(day);
    } catch {
      continue;
    }
    const metres = Math.round(item.distance || item.icu_distance);
    const activeMs = Math.round(item.moving_time * 1000);
    if (
      age < 0 ||
      age > 28 ||
      !(
        metres > 0 &&
        metres <= 500000 &&
        activeMs > 0 &&
        activeMs <= 86400000 &&
        (metres * 1000) / activeMs <= 12
      ) ||
      !item.id ||
      !/^[\w.:+-]{1,100}$/.test(String(item.id))
    )
      continue;
    const id = source + ':' + item.id;
    const start = Date.parse(item.start_date);
    runs.set(id, {
      day,
      id,
      source,
      start: Number.isFinite(start) ? start : undefined,
      sport: 'run',
      metres,
      activeMs,
      unknownMs: 0,
      estimatedMm: 0,
      finished: true,
      load: item.icu_rpe >= 7 ? 'quality' : activeMs >= 5400000 ? 'long' : undefined,
    });
  }
  return [...runs.values()];
}
// Native runs take precedence over copies on a provider. Different providers may
// use different IDs. Keep distinct starts (including doubles) when known.
export function mergeRuns(local: Activity[], imported: Imported[]) {
  const result = [...local];
  for (const r of imported) {
    if (
      result.some(
        (a) =>
          a.id === r.id ||
          (a.day === r.day &&
            (a as Imported).source !== r.source &&
            (r.start && (a as Imported).start
              ? Math.abs(r.start - (a as Imported).start!) < 90000
              : Math.abs(a.metres - r.metres) <= Math.max(100, r.metres * 0.03) &&
                Math.abs(a.activeMs - r.activeMs) <= Math.max(90000, r.activeMs * 0.06))),
      )
    )
      continue;
    result.push(r);
  }
  return result;
}
export function baseline(rows: Activity[], today: string) {
  const now = epoch(today);
  const valid = rows.filter(
    (r) =>
      r.sport === 'run' &&
      r.finished &&
      !r.estimatedMm &&
      !r.unknownMs &&
      r.metres > 0 &&
      r.activeMs > 0 &&
      epoch(r.day) < now &&
      now - epoch(r.day) <= 28,
  );
  const weeks = new Set(valid.map((r) => Math.floor((now - epoch(r.day) - 1) / 7))).size;
  const count = new Set(valid.map((r) => r.day)).size;
  const fresh = valid.some((r) => now - epoch(r.day) <= 7);
  const weekly = Math.round(valid.reduce((n, r) => n + r.metres, 0) / 4);
  const speeds = valid
    .filter((a) => a.activeMs >= 600000 && a.metres >= 1000)
    .map((a) => (1000 * a.metres) / a.activeMs)
    .filter((v) => v >= 1.65 && v <= 7)
    .sort((a, b) => a - b);
  return {
    weeks,
    count,
    fresh,
    weekly,
    days: Math.max(1, Math.round(count / 4)),
    longest: Math.max(0, ...valid.map((a) => a.metres)),
    sufficient: weeks === 4 && count >= 4 && fresh && speeds.length >= 3,
    pace: speeds.length >= 3 ? Math.round(1000 / speeds[Math.floor(speeds.length / 2)]) : null,
  };
}
