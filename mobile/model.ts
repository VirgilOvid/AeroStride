import { calendar, choices, compile, compileManual, epoch, goal, intake } from '../core/index.ts';
import type { Activity, Limits, Session, Workout, Step, Block } from '../core/index.ts';

export const levels = ['Aspirant', 'Developing', 'Established', 'Competitive', 'Elite'];
export const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const focuses = ['Any', 'Easy', 'Steady', 'Sub-T', 'Threshold', 'VO₂ max'];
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
export type Card = { title: string; focus: string; min: number; detail: string; workout: Workout };
const timed = (phase: Step['phase'], min: number, target = 'easy'): Step => ({
  phase,
  seconds: min * 60,
  target,
});
function card(
  id: string,
  title: string,
  focus: string,
  min: number,
  detail: string,
  blocks: Block[],
): Card {
  return { title, focus, min, detail, workout: { id, version: 1, status: 'fixture', blocks } };
}
function sets(n: number, length: number, rest: number, target: string, wu = 10, cd = 8): Block[] {
  return [
    timed('warmup', wu),
    { repeat: n, work: timed('work', length, target), between: timed('recover', rest) },
    timed('cooldown', cd),
  ];
}
export const library = [
  card(
    'singles',
    'Norwegian Singles 5×6m',
    'Sub-T',
    3,
    '30 min controlled · 2 min easy between',
    sets(5, 6, 2, 'controlled', 10, 7),
  ),
  card(
    'short',
    'Short singles 3×5m',
    'Sub-T',
    3,
    '15 min controlled · 90 s easy between',
    sets(3, 5, 1.5, 'controlled'),
  ),
  card(
    'longer',
    'Sustained efforts 2×10m',
    'Sub-T',
    3,
    '20 min controlled · 3 min easy between',
    sets(2, 10, 3, 'controlled'),
  ),
  card('base', 'Easy aerobic base', 'Easy', 1, 'Continuous · conversational effort', [
    timed('work', 30),
  ]),
  card('light', 'Short easy run', 'Easy', 1, '20 min at easy effort', [timed('work', 20)]),
  card('walk', 'Foundation run / walk', 'Easy', 1, '8 × 1 min easy · 2 min walks', [
    timed('walk', 5),
    { repeat: 8, work: timed('work', 1), between: timed('walk', 2), includeLastRecovery: true },
    timed('walk', 5),
  ]),
  card(
    'cruise',
    'Steady cruise 3×4m',
    'Steady',
    2,
    '12 min steady · 2 min easy between',
    sets(3, 4, 2, 'steady'),
  ),
  card('track', 'Track repeats 4×400 m', 'Steady', 2, '400 m controlled · 90 s walks', [
    timed('warmup', 10),
    {
      repeat: 4,
      work: { phase: 'work', metres: 400, target: 'controlled' },
      between: timed('walk', 1.5),
    },
    timed('cooldown', 8),
  ]),
  card(
    'threshold',
    'Threshold 6×4m',
    'Threshold',
    3,
    '24 min at threshold · 90 s easy between',
    sets(6, 4, 1.5, 'threshold'),
  ),
  card(
    'vo2',
    'Aerobic power 4×3m',
    'VO₂ max',
    3,
    '12 min fast · 3 min easy between',
    sets(4, 3, 3, 'fast'),
  ),
  card('drill', 'Form drills 4×20s', 'Easy', 2, '4 relaxed drills with walking breaks', [
    timed('warmup', 10),
    { repeat: 4, work: timed('drill', 1 / 3, 'relaxed'), between: timed('walk', 1) },
    timed('cooldown', 6),
  ]),
];
export function manual(count: number, value: number, metres: boolean, rest: number): Card {
  const work: Step = metres
    ? { phase: 'work', metres: value, target: 'open' }
    : { phase: 'work', seconds: value, target: 'open' };
  const blocks: Block[] = [
    {
      repeat: count,
      work,
      between: rest ? { phase: 'recover', seconds: rest, target: 'easy' } : undefined,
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
    title: count + ' × ' + (metres ? value + ' m' : clock(value)),
    focus: 'Personal',
    min: 1,
    detail: count > 1 && rest ? clock(rest) + ' easy between' : 'Open effort',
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
export const initial = (today: string) => ({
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
});
export type Plan = ReturnType<typeof initial>;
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
    history,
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
    };
  });
}
// Only for the synthetic workspace. Future availability is never credited as running.
export function options(today: string, p: Plan, history: Activity[], focus: string) {
  const { runner, dates } = validatePlan(
    p,
    calendar(p.event, p.weeks).start,
    history.filter((r) => r.day < today),
    today,
  );
  if (
    today < dates.start ||
    today >= p.event ||
    !p.cleared ||
    !p.caps[dow(today)] ||
    history.some((a) => a.day === today)
  )
    return [];
  const pool = library.filter(
    (c) => c.min <= runner.level && (focus === 'Any' ? c.focus === 'Easy' : c.focus === focus),
  );
  if (!pool.length) return [];
  const limits: Limits = {
    today,
    event: p.event,
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    level: runner.level,
    daysMonSun: p.caps,
    weeklyLimitM: runner.openingWeeklyCeilingM,
    restDates: [],
    completed: history,
    doublesEligible: false,
    longDays: p.long,
    cleared: p.cleared,
  };
  const proposals: Session[] = pool.map((c) => ({
    id: 'today',
    day: today,
    start: new Date(today + 'T08:00:00').toISOString(),
    workout: c.workout,
    minMps: 2,
    maxMps: 4,
    minLevel: c.min,
    maxLevel: 5,
    intent: c.focus,
    demanding: c.focus !== 'Easy',
    recoveryH: 0,
  }));
  const r = choices('today', [proposals[0]], proposals.slice(1), limits, true);
  return [r.recommended, r.shorter, r.different].flatMap((x, i) =>
    x
      ? [
          {
            label: ['Recommended', 'Shorter', 'Different format'][i],
            card: pool.find((c) => c.workout === x.session.workout)!,
          },
        ]
      : [],
  );
}
