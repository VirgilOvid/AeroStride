import { calendar, epoch, goal, intake, uniqueRuns } from './intake.ts';
import { compile, compileManual } from './workouts.ts';
import { library, byId } from './catalog.ts';
import type { Entry, Card } from './catalog.ts';
import type { Activity } from './progress.ts';

export const programs = {
  start: 'Start running',
  return: 'Return to running',
  fitness: 'General fitness',
  base: 'Build endurance',
  race: 'Train for a race',
} as const;
export type Plan = {
  mode?: keyof typeof programs;
  skipped?: string[];
  paused?: boolean;
  fromHistory?: boolean;
  event: string;
  weeks: number;
  metres: number;
  seconds: number;
  experience: 1 | 2 | 3 | 4 | 5;
  reported: number;
  limit: number;
  caps: number[];
  long: number[];
  cleared: boolean;
  days?: number;
  structured?: boolean;
  hills?: boolean;
};
export type Agenda = Record<string, { id: string; card: Card }>;
export type Family = 'Mile' | '3K' | '5K' | '10K' | 'Half' | 'Marathon';
type Role = 'Easy' | 'Long' | 'Quality';
type Phase = 'Foundation' | 'Build' | 'Race specific' | 'Cutback' | 'Taper';
type Candidate = { card: Entry; seconds: number; metres: number; work: number; shape: string };
export type Day = {
  day: string;
  phase: Phase;
  role: Role | 'Rest';
  reason: string;
  review: boolean;
  primary?: Candidate;
  alternatives: { label: string; card: Entry }[];
};
const dow = (d: number) => (d + 3) % 7;
const monday = (d: number) => d - dow(d);
export const family = (m: number): Family =>
  m < 2300
    ? 'Mile'
    : m < 4000
      ? '3K'
      : m < 7500
        ? '5K'
        : m < 14000
          ? '10K'
          : m < 30000
            ? 'Half'
            : 'Marathon';
const specific: Record<Family, string[][]> = {
  Mile: [
    ['AS-MILE', 'AS-SHORT', 'AS-STRIDE'],
    ['RUN-ANA-05', 'AS-MILE', 'AS-SHORT'],
  ],
  '3K': [
    ['AS-3K', 'AS-MILE', 'AS-SHORT'],
    ['RUN-ANA-03', 'AS-LAPS', 'RUN-VO2-02'],
  ],
  '5K': [
    ['AS-5K', 'AS-LAPS', 'RUN-VO2-02'],
    ['RUN-VO2-05', 'AS-LAPS', 'AS-5K', 'RUN-VO2-02'],
  ],
  '10K': [
    ['AS-10K', 'AS-10SHORT', 'AS-10FLOW'],
    ['AS-10FLOW', 'AS-10SHORT', 'AS-10K'],
  ],
  Half: [
    ['AS-HALF', 'AS-TEMPO', 'RUN-NS-02'],
    ['RUN-THR-01', 'AS-TEMPO', 'RUN-PRG-02'],
  ],
  Marathon: [
    ['RUN-PRG-04', 'AS-MP', 'AS-MPRO', 'AS-BUILD'],
    ['AS-MPRO', 'AS-MP', 'RUN-PRG-02'],
  ],
};
const method: Record<Family, string> = {
  Mile: 'Relaxed speed and mile rhythm',
  '3K': 'Running economy and 3K rhythm',
  '5K': 'Even reps at current 5K effort',
  '10K': 'Longer efforts at current 10K rhythm',
  Half: 'Sustained tempo and endurance',
  Marathon: 'Long aerobic running and marathon rhythm',
};
export function phaseFor(index: number, weeks: number, race: Family): Phase {
  const left = weeks - index;
  if (left === 1 || (left === 2 && race === 'Marathon' && weeks >= 8)) return 'Taper';
  if (left > 3 && (index + 1) % 4 === 0) return 'Cutback';
  if (index < Math.floor(weeks * 0.3)) return 'Foundation';
  if (left <= Math.max(3, Math.ceil(weeks * 0.35))) return 'Race specific';
  return 'Build';
}
function keyPool(race: Family, phase: Phase, week: number, hills: boolean) {
  const speed = ['RUN-STR-02', 'RUN-STR-01', 'AS-STRIDE', 'AS-SHORT', 'AS-RHYTHM'];
  if (phase === 'Taper') return ['RUN-BASE-08', 'AS-SHORT', 'AS-RHYTHM'];
  if (phase === 'Foundation')
    return week % 2 ? ['AS-STRIDE', ...speed.filter((id) => id !== 'AS-STRIDE')] : [];
  if (phase === 'Cutback') return [];
  if (phase === 'Race specific')
    return [
      ...specific[race][week % 2],
      ...(race === 'Half' || race === 'Marathon' ? ['AS-EIGHT'] : []),
      ...speed,
    ];
  if (hills && week % 3 === 1)
    return ['RUN-THR-07', 'AS-CLIMB', 'AS-HILL', 'RUN-BASE-05', 'AS-ROLL'];
  if (week % 2 === 0)
    return [
      ...(week % 4 === 0 ? ['AS-BUILD', 'RUN-PRG-01'] : ['RUN-THR-02', 'RUN-THR-01']),
      'RUN-NS-02',
      'RUN-NS-01',
      'AS-TEMPO',
      'AS-EIGHT',
    ];
  if (race === 'Mile' || race === '3K') return ['RUN-ANA-02', 'RUN-FAR-04', ...speed];
  if (race === '5K' || race === '10K')
    return [
      'RUN-FAR-03',
      'RUN-FAR-02',
      'RUN-THR-03',
      'RUN-VO2-03',
      'RUN-VO2-02',
      'RUN-VO2-01',
      'RUN-FAR-01',
      'AS-LAPS',
    ];
  return ['RUN-PRG-02', 'RUN-NS-02', 'RUN-PRG-01', 'AS-TEMPO', 'AS-EIGHT'];
}
function choices(pool: Candidate[], primary: Candidate, fallback: Candidate[]) {
  // Never spend more time, distance or hard running than the reserved session.
  const seen = new Set<string>();
  function distinct(x: Candidate) {
    const id = compile(x.card.workout).wire.split(';').slice(1).join(';');
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  }
  distinct(primary);
  const smaller = (x: Candidate) =>
    x.seconds <= primary.seconds && x.metres <= primary.metres && x.work <= primary.work;
  // A shorter option never asks for a faster race rhythm.
  const effort = (c: Entry) =>
    Math.max(
      ...compile(c.workout).steps.map((s) => {
        if (s.phase !== 'work') return 0;
        if (['mile', '3k', 'fast'].includes(s.target)) return 5;
        if (['5k', 'brisk', 'uphill', 'relaxed'].includes(s.target)) return 4;
        if (['10k', 'tempo', 'controlled'].includes(s.target)) return 3;
        if (['half', 'marathon'].includes(s.target)) return 2;
        return ['float', 'steady'].includes(s.target) ? 1 : 0;
      }),
    );
  const peak = effort(primary.card);
  const others = pool.filter(
    (x) =>
      x.card.focus === primary.card.focus && smaller(x) && effort(x.card) <= peak && distinct(x),
  );
  const shorter =
    others.find((x) => x.seconds < primary.seconds && x.shape === primary.shape) ??
    others.find((x) => x.seconds < primary.seconds);
  const different = others.find(
    (x) => x !== shorter && x.shape !== primary.shape && x.shape !== shorter?.shape,
  );
  const result: { label: string; card: Entry }[] = [];
  if (shorter) result.push({ label: 'Shorter', card: shorter.card });
  if (different) result.push({ label: 'Different format', card: different.card });
  const easy = fallback
    .filter((x) => smaller(x) && distinct(x))
    .sort((a, b) => b.seconds - a.seconds);
  if (result.length < 2 && easy.length) {
    const short = easy.find((x) => x.seconds <= primary.seconds * 0.65);
    if (!result.length && short) result.push({ label: 'Short easy run', card: short.card });
    const alternate = easy.find((x) => !result.some((o) => o.card === x.card));
    if (alternate)
      result.push({
        label: primary.card.focus === 'Long' ? 'Less endurance' : 'Easy instead',
        card: alternate.card,
      });
  }
  return result;
}
// Estimates reserve time and distance together. Never derive training pace from the desired finish.
export function cost(card: Card, slow: number, fast: number) {
  const dose =
    card.workout.status === 'manual' ? compileManual(card.workout) : compile(card.workout);
  let seconds = 0,
    metres = 0,
    work = 0;
  for (const step of dose.steps) {
    const walk = step.phase === 'walk';
    const easy =
      step.phase !== 'work' || ['gentle', 'easy', 'rolling', 'endurance'].includes(step.target);
    const time = step.seconds ?? step.metres! / (walk ? 0.9 : slow);
    seconds += time;
    metres += step.metres ?? time * (walk ? 2 : easy ? fast : fast * 1.25);
    if (!easy) work += time;
  }
  return {
    seconds: Math.ceil(seconds),
    metres: Math.ceil(metres),
    work: Math.ceil(work),
    shape: ('format' in card ? card.format : 'Manual') + '-' + (dose.fixedMm ? 'distance' : 'time'),
  };
}
const ids = (...list: string[]) => list.map((s) => byId.get(s)!);
function actuals(rows: Activity[], today: number) {
  const runs = uniqueRuns(rows);
  const map = new Map(rows.filter((x) => x.sport === 'run').map((x) => [x.id, x]));
  return runs.map((r) => map.get(r.id)!).filter((a) => epoch(a.day) <= today);
}
export function runningPlan(
  today: string,
  p: Plan,
  rows: Activity[],
  agenda: Agenda = {},
  check?: { verifiedEventLevel: number },
) {
  goal({ metres: p.metres, timeSec: p.seconds || undefined });
  const now = epoch(today),
    dates = calendar(p.event, p.weeks),
    race = family(p.metres);
  const runs = actuals(rows, now);
  const reliable = runs.filter(
    (a) => a.activeMs > 0 && !a.unknownMs && !a.estimatedMm && a.metres > 0,
  );
  const eventPlan = !p.mode || p.mode === 'race';
  const active = p.cleared && !p.paused;
  const skipped = new Set(p.skipped);
  // No local observations yet is distinct from a confirmed interruption.
  const runner = intake({
    today,
    experience: p.experience,
    reportedWeeklyM: p.reported,
    weeklyLimitM: p.limit,
    daysMonSun: p.caps,
    longDays: p.long,
    cleared: active,
    history: runs.length ? reliable : undefined,
    verifiedEventLevel: check?.verifiedEventLevel,
  });
  const recent = reliable.filter(
    (a) => epoch(a.day) < now && now - epoch(a.day) <= 28 && a.finished,
  );
  const returning = !recent.some((a) => now - epoch(a.day) <= 7);
  const regular = new Set(recent.map((a) => Math.floor((now - epoch(a.day) - 1) / 7))).size === 4;
  const speeds = recent
    .map((r) => (1000 * r.metres) / r.activeMs)
    .filter((v) => v >= 1 && v <= 7)
    .sort((a, b) => a - b);
  const typical = speeds[Math.floor(speeds.length / 2)] ?? 2;
  const slow = Math.max(1, typical * 0.78),
    fast = Math.min(7, typical * 1.18);
  const count = new Set(recent.map((r) => r.day)).size;
  const novice =
    runner.level === 1 || count < 4 || !speeds.length || returning || !regular || typical < 1.65;
  const provisional =
    p.experience >= 2 &&
    p.reported > 0 &&
    !regular &&
    (!runs.length || (recent.length > 0 && !returning && typical >= 1.65)) &&
    p.mode !== 'start' &&
    p.mode !== 'return';
  const starting =
    runner.distanceReview ||
    runner.openingWeeklyCeilingM === 0 ||
    (novice &&
      !regular &&
      recent.every((a) => a.workoutId === 'AS-WALK' || a.workoutId === 'AS-FIRST'));
  if (p.days !== undefined && (!Number.isInteger(p.days) || p.days < 1 || p.days > 7))
    throw Error('Running days must be between 1 and 7');
  const freq = provisional
    ? Math.min(p.days ?? 3, 3)
    : Math.min(
        p.days ?? 4,
        novice ? 3 : runner.level === 2 ? 4 : 6,
        starting ? 3 : Math.max(1, Math.ceil(count / 4)),
      );
  const ceiling = provisional
    ? Math.min(p.limit, p.reported)
    : starting
      ? p.limit
      : runner.openingWeeklyCeilingM;
  const first = epoch(dates.start);
  const block = (t: number) => Math.floor((t - first) / 7);
  const reserved = new Map<number, number>();
  const days: Day[] = dates.dates.map((day, i) => ({
    day,
    phase: eventPlan
      ? phaseFor(Math.floor(i / 7), p.weeks, race)
      : Math.floor(i / 7) % 4 === 3
        ? 'Cutback'
        : i < 14
          ? 'Foundation'
          : 'Build',
    role: 'Rest',
    reason: 'Recovery',
    review: false,
    alternatives: [],
  }));
  const used = new Map<number, number>();
  const occupied = new Set<number>(),
    demanding = new Set<number>(),
    longs = new Set<number>(),
    keys = new Set<number>();
  const uncertain = new Set<number>();
  const charge = (t: number, m: number) => {
    occupied.add(t);
    reserved.set(block(t), (reserved.get(block(t)) ?? 0) + m);
    used.set(monday(t), (used.get(monday(t)) ?? 0) + m);
  };
  for (const r of runs) {
    const t = epoch(r.day);
    charge(t, r.metres);
    if (r.unknownMs || r.estimatedMm) uncertain.add(monday(t));
    if (!r.finished || r.unknownMs || r.estimatedMm) {
      demanding.add(t);
      keys.add(t);
      longs.add(t);
    }
    if (r.load === 'quality' || r.load === 'long' || !r.load) {
      demanding.add(t);
      if (r.load !== 'long' || r.mixedLong) keys.add(t);
      if (r.load !== 'quality') longs.add(t);
    }
  }
  for (const [day, slot] of Object.entries(agenda)) {
    const t = epoch(day);
    if (t < now || occupied.has(t)) continue;
    const budget = cost(slot.card, slow, fast);
    charge(t, budget.metres);
    demanding.add(t);
    keys.add(t);
    longs.add(t);
  }
  const candidates = library
    .filter((c) => c.access === 'plan' && c.min <= runner.level && c.max >= runner.level)
    .map((card) => ({ card, ...cost(card, slow, fast) }));
  const byCard = new Map(candidates.map((x) => [x.card, x]));
  const available = (t: number) =>
    active &&
    !skipped.has(new Date(t * 86400000).toISOString().slice(0, 10)) &&
    t >= now &&
    !!p.caps[dow(t)] &&
    !occupied.has(t) &&
    !uncertain.has(monday(t));
  // For the current alpha, optional mixed long work consumes the week's quality slot.
  const near = (set: Set<number>, t: number, spacing: number) =>
    [...set].some((d) => Math.abs(t - d) < spacing);
  function fitsFrequency(t: number) {
    if (novice && near(occupied, t, 2)) return false;
    for (let i = t - 6; i <= t; i++) {
      let n = 0;
      for (let j = i; j < i + 7; j++) if (occupied.has(j)) n++;
      if (n >= freq) return false;
    }
    return true;
  }
  const last30 = runner.longest30M ?? 0;
  // Plan future weeks from the same baseline. A draft session never becomes evidence.
  const foundationOnly =
    eventPlan && p.metres >= 30000 && (novice || (p.weeks <= 4 && last30 < p.metres * 0.6));
  const phases = { Foundation: 0.83, Build: 1, 'Race specific': 1, Cutback: 0.74, Taper: 0.56 };
  function insert(d: Day, role: Role, week: number) {
    const t = epoch(d.day),
      dowIndex = dow(t),
      toRace = epoch(p.event) - t;
    if (!available(t) || !fitsFrequency(t)) return false;
    if (role !== 'Easy' && (novice || near(demanding, t, 3))) return false;
    if (role === 'Long' && (!p.long.includes(dowIndex) || near(longs, t, 7) || toRace <= 7))
      return false;
    if (
      role === 'Quality' &&
      (foundationOnly ||
        (d.phase === 'Taper' && toRace > 7) ||
        !p.structured ||
        near(keys, t, 7) ||
        toRace <= 3 ||
        freq < 3 ||
        count < 8)
    )
      return false;
    const factor = d.phase === 'Taper' && toRace > 7 ? 0.74 : phases[d.phase];
    const remaining = Math.min(
      ceiling - (used.get(monday(t)) ?? 0),
      ceiling * factor - (reserved.get(week) ?? 0),
    );
    const distCap = Math.min(
      remaining,
      provisional
        ? Math.min(6000, Math.max(1500, ceiling / freq))
        : starting
          ? Infinity
          : last30 * 1.1,
    );
    const minutes = p.caps[dowIndex];
    const maxDistance = Math.min(
      distCap,
      novice
        ? Infinity
        : ceiling *
            factor *
            (role === 'Long' ? 0.38 : role === 'Quality' ? 0.32 : Math.min(0.42, 1 / freq)),
    );
    const fits = (x: Candidate) =>
      x.seconds <= minutes * 60 &&
      x.metres <= maxDistance &&
      (role !== 'Quality' ||
        x.work <= Math.min((runner.level === 2 ? 15 : 35) * 60, (ceiling / typical) * 0.2));
    const ordered = (list: string[]) =>
      ids(...list).flatMap((card) => {
        const x = byCard.get(card);
        return x && fits(x) ? [x] : [];
      });
    let pool: Candidate[];
    if (role === 'Quality') {
      pool = ordered(keyPool(race, d.phase, week, !!p.hills));
      if (runner.level === 2)
        pool = pool.filter(
          (x) =>
            x.card.focus === 'Speed' ||
            x.card.format === 'Fartlek' ||
            [
              'RUN-BASE-05',
              'RUN-PRG-01',
              'RUN-NS-01',
              'AS-ROLL',
              'AS-HILL',
              'AS-EIGHT',
              'AS-LAPS',
              'RUN-VO2-01',
            ].includes(x.card.workout.id),
        );
    } else if (provisional) {
      // A self-report supports easy running only. Never manufacture past activities.
      const cycle = (week + dowIndex) % 3;
      pool = ordered(
        [
          ...(p.reported >= 18000
            ? [cycle === 0 ? 'AS-E25' : cycle === 1 ? 'AS-K4' : 'AS-E20']
            : []),
          ...(p.reported >= 10000 ? ['AS-E20', 'AS-K3'] : []),
          'AS-E15',
          'AS-K2',
          'AS-E10',
          'AS-FIRST',
          'AS-WALK',
        ].filter((id, index, a) => a.indexOf(id) === index),
      );
    } else if (novice) {
      const longest = Math.max(0, ...recent.map((a) => a.activeMs / 60000));
      // Earn each bridge from recorded completions. A future calendar entry earns nothing.
      const done = (id: string) => recent.filter((a) => a.workoutId === id).length >= 2;
      const path = [
        'AS-WALK',
        'AS-FIRST',
        'AS-WR',
        'AS-BRIDGE',
        'RUN-T1-RW-01',
        'RUN-T1-RW-02',
        'RUN-T1-RW-03',
        'RUN-T1-RW-04',
        'RUN-T1-RW-05',
        'RUN-T1-RW-06',
        'RUN-LR-01',
      ];
      const reached = path.reduce((k, id, i) => (done(id) ? i + 1 : k), 0);
      // Run/walk programs progress on completed steps. An unknown baseline stays time-first.
      const guided =
        p.mode === 'start' || p.mode === 'return' || (p.mode && p.experience === 1 && !p.reported);
      const stage = guided
        ? returning
          ? 1
          : Math.max(1, Math.min(path.length - 1, reached))
        : returning
          ? 0
          : Math.min(starting ? 1 : path.length - 1, reached);
      const list =
        stage || returning || starting || typical < 1.65
          ? path.slice(0, stage + 1).reverse()
          : longest < 22
            ? ['AS-WR', 'AS-E10', 'AS-WALK']
            : longest < 35
              ? ['AS-BRIDGE', 'AS-E15', 'AS-E10', 'AS-WR']
              : ['RUN-T1-RW-01', 'AS-BRIDGE', 'AS-E20', 'AS-LOOP'];
      pool = ordered(list).filter(
        (x) =>
          x.card.focus !== 'Long' ||
          (p.long.includes(dowIndex) && !near(longs, t, 7) && toRace > 7),
      );
      if (pool[0]?.card.focus === 'Long') role = 'Long';
    } else {
      const easyShare = [0.17, 0.19, 0.14, 0.15, 0.18, 0.16, 0.17][(week + dowIndex) % 7];
      const goal =
        role === 'Long'
          ? Math.min(
              maxDistance,
              last30 *
                (race === 'Mile' || race === '3K'
                  ? 0.72
                  : race === '5K'
                    ? 0.8
                    : race === '10K'
                      ? 0.9
                      : race === 'Half'
                        ? 0.96
                        : 1),
            )
          : Math.min(
              maxDistance,
              ceiling * factor * (d.phase === 'Taper' && toRace <= 7 ? 0.135 : easyShare),
            );
      const score = (x: Candidate) =>
        Math.abs(goal - x.metres) + (x.metres > goal ? 0.3 * (x.metres - goal) : 0);
      pool = candidates
        .filter(
          (x) =>
            x.card.focus === role &&
            x.work === 0 &&
            fits(x) &&
            (role === 'Long'
              ? x.card.format === 'Endurance'
              : x.card.format === 'Continuous' || x.card.format === 'Recovery') &&
            x.card.workout.id !== 'AS-WALK' &&
            (role !== 'Long' || x.metres >= ceiling * 0.2),
        )
        .sort((a, b) => score(a) - score(b) || a.seconds - b.seconds);
    }
    if (
      role === 'Long' &&
      !novice &&
      p.structured &&
      !foundationOnly &&
      ['Half', 'Marathon'].includes(race) &&
      d.phase === 'Build' &&
      week % 4 === 2 &&
      last30 >= 16000 &&
      ceiling >= 45000 &&
      !near(keys, t, 7)
    ) {
      pool = [...ordered(['AS-NEG']), ...pool];
    }
    if (!pool.length) return false;
    const selected = pool[0];
    d.primary = selected;
    d.role = role;
    d.alternatives = choices(
      pool,
      selected,
      role === 'Easy' || novice
        ? []
        : candidates.filter(
            (x) =>
              x.card.focus === 'Easy' && x.card.format === 'Continuous' && x.work === 0 && fits(x),
          ),
    );
    d.review =
      starting ||
      !reliable.some(
        (r) => t - epoch(r.day) >= 1 && t - epoch(r.day) <= 30 && r.metres * 1.1 >= selected.metres,
      );
    d.reason =
      role === 'Long' && selected.work
        ? 'Steady finish in place of a separate faster workout'
        : role === 'Quality'
          ? d.phase === 'Race specific'
            ? method[race]
            : d.phase === 'Taper'
              ? 'Short relaxed tune-up'
              : 'Practice a change of rhythm'
          : role === 'Long'
            ? 'Build endurance on your preferred day'
            : novice
              ? 'Time on feet with room to recover'
              : d.phase === 'Cutback'
                ? 'Lighter week for recovery'
                : d.phase === 'Taper'
                  ? 'Less volume before race day'
                  : 'Keep the effort conversational';
    charge(t, selected.metres);
    if (role !== 'Easy') {
      demanding.add(t);
      (role === 'Long' ? longs : keys).add(t);
      if (selected.work) keys.add(t);
    }
    return true;
  }
  for (let w = 0; w < p.weeks; w++) {
    const week = days.slice(w * 7, w * 7 + 7);
    if (freq >= 3 && !novice && p.mode !== 'start' && p.mode !== 'return') {
      if (p.mode !== 'fitness')
        week
          .filter((d) => d.phase !== 'Cutback' && d.phase !== 'Taper')
          .some((d) => insert(d, 'Long', w));
      const order = [1, 2, 0, 3, 4, 5, 6];
      if (eventPlan || p.mode === 'fitness') order.some((i) => insert(week[i], 'Quality', w));
    }
  }
  for (let w = 0; w < p.weeks; w++) {
    const week = days.slice(w * 7, w * 7 + 7);
    // Spread easy days around the anchors, leaving a complete rest day after a long effort.
    for (const i of [0, 3, 5, 2, 4, 1, 6]) {
      const d = week[i],
        t = epoch(d.day);
      if (!demanding.has(t - 1) && (!eventPlan || epoch(p.event) - t > 1)) insert(d, 'Easy', w);
    }
  }
  for (const d of days) {
    if (d.primary) continue;
    const t = epoch(d.day);
    d.reason =
      t < now
        ? 'Past day'
        : skipped.has(d.day)
          ? 'Skipped'
          : !active
            ? 'Training paused'
            : !p.caps[dow(t)]
              ? 'Unavailable'
              : occupied.has(t)
                ? 'Already scheduled or recorded'
                : uncertain.has(monday(t))
                  ? 'Review incomplete distance data'
                  : t === epoch(p.event) - 1
                    ? 'Rest before race day'
                    : 'Recovery or weekly limit';
  }
  const warning = !active
    ? 'Training paused'
    : foundationOnly
      ? 'Foundation only. Marathon readiness needs review. Consider a later date or a shorter event.'
      : provisional
        ? 'Easy runs based on your answers. Recorded runs will refine the plan.'
        : p.mode === 'start' || p.mode === 'return'
          ? 'Run at a comfortable effort. Finish two sessions at each step before progressing.'
          : starting
            ? last30
              ? 'Review recent mileage in Plan before progressing.'
              : 'Start at a comfortable effort. Your plan adapts as you log runs.'
            : race === 'Marathon' && last30 < p.metres * 0.5
              ? 'Endurance needs review. Current long runs are limited by your recorded history. Reassess your race date as you build.'
              : !days.some((d) => d.primary) && dates.event > today
                ? 'No sessions fit the current limits. Review your calendar.'
                : '';
  return {
    days,
    runner,
    race,
    title: eventPlan ? race : programs[p.mode!],
    provisional,
    warning,
    ceiling,
    budget: (card: Card) => cost(card, slow, fast),
  };
}
