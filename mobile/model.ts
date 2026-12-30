import { calendar, epoch, goal, intake, compile, compileManual } from '../core/index.ts';
import type { Activity, Workout, Step, Block } from '../core/index.ts';
import type { Plan } from '../core/running.ts';
import type { Card } from '../core/catalog.ts';
export type { Plan, Card };
export { focuses, library } from '../core/catalog.ts';
export { levels } from '../core/intake.ts';
export const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const scale = (mi: boolean) => (mi ? 1609.344 : 1000);
export const unit = (mi: boolean) => (mi ? 'mi' : 'km');
export function distance(m: number, mi: boolean) {
  return +(m / scale(mi)).toFixed(2) + ' ' + unit(mi);
}
export function clock(sec: number) {
  const n = Math.round(sec);
  return (
    (n >= 3600 ? Math.floor(n / 3600) + ':' : '') +
    String(Math.floor(n / 60) % 60).padStart(n >= 3600 ? 2 : 1, '0') +
    ':' +
    String(n % 60).padStart(2, '0')
  );
}
export function local(d = new Date()) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-');
}
export const add = (day: string, n: number) =>
  new Date((epoch(day) + n) * 86400000).toISOString().slice(0, 10);
export const dow = (day: string) => (epoch(day) + 3) % 7;
export const dateLabel = (date: string) =>
  new Date(date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
export function manual(
  count: number,
  value: number,
  metres: boolean,
  rest: number,
  restMetres = false,
): Card {
  const work: Step = metres
    ? { phase: 'work', metres: value, target: 'open' }
    : { phase: 'work', seconds: value, target: 'open' };
  const blocks: Block[] = [
    {
      repeat: count,
      work,
      between:
        count > 1 && rest
          ? restMetres
            ? { phase: 'recover', metres: rest, target: 'jog' }
            : { phase: 'recover', seconds: rest, target: 'easy' }
          : undefined,
    },
  ];
  const workout: Workout = { id: 'personal', version: 1, status: 'manual', blocks };
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > 100 ||
    !Number.isInteger(rest) ||
    rest < 0 ||
    rest > 3600
  )
    throw Error('Check repeats and recovery');
  const result = compileManual(workout);
  if (result.fixedMm > 100000000 || result.fixedMs > 86400000) throw Error('Check totals');
  return {
    title: (count > 1 ? count + ' × ' : 'Continuous · ') + (metres ? value + ' m' : clock(value)),
    focus: 'Personal',
    min: 1,
    detail:
      count > 1 && rest
        ? (restMetres ? rest + ' m' : clock(rest)) + ' easy between'
        : 'Open effort',
    workout,
  };
}
export function dose(c: Card) {
  return c.workout.status === 'manual'
    ? compileManual(c.workout)
    : compile(c.workout, { fixtures: true });
}
export function total(c: Card, mi: boolean) {
  const { fixedMm, fixedMs } = dose(c);
  return [
    fixedMs ? (fixedMs % 60000 ? clock(fixedMs / 1000) : fixedMs / 60000 + ' min') : '',
    fixedMm ? distance(fixedMm / 1000, mi) : '',
  ]
    .filter(Boolean)
    .join(' + ');
}
export const initial = (today: string): Plan => ({
  event: add(today, 84),
  weeks: 12,
  metres: 42195,
  seconds: 11100,
  experience: 3 as 1 | 2 | 3 | 4 | 5,
  reported: 42000,
  limit: 50000,
  caps: [60, 60, 60, 60, 60, 65, 90],
  long: [6],
  cleared: true,
  days: 4,
  structured: true,
  hills: false,
});

export function validatePlan(p: Plan, today: string, history?: Activity[], observedOn = today) {
  const dates = calendar(p.event, p.weeks);
  if (dates.start < today) throw Error('Select a later event or fewer weeks.');
  if (!p.caps.some(Boolean) || !p.limit) throw Error('Set available days and weekly distance.');
  const target = goal({ metres: p.metres, timeSec: p.seconds || undefined });
  const runner = intake({
    today: observedOn,
    experience: p.experience,
    reportedWeeklyM: p.reported,
    weeklyLimitM: p.limit,
    daysMonSun: p.caps,
    longDays: p.long,
    cleared: p.cleared,
    history: history?.some((r) => r.sport === 'run') ? history : undefined,
  });
  return { dates, target, runner };
}
export function samples(today: string): Activity[] {
  return [1, 3, 5, 7, 8, 10, 12, 14, 15, 17, 19, 21, 22, 24, 26, 28].map((n, i) => {
    const metres = [8000, 12000, 6000, 16000][i % 4];
    return {
      day: add(today, -n),
      id: 'demo' + i,
      sport: 'run',
      metres,
      activeMs: metres * 310,
      estimatedMm: 0,
      unknownMs: 0,
      finished: true,
      load: i % 4 === 3 ? 'long' : 'easy',
    };
  });
}
