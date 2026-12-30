import type { Block, Step, Workout } from './workouts.ts';
import { MILE } from './intake.ts';
export const focuses = ['Easy', 'Long', 'Tempo', 'Intervals', 'Hills', 'Speed'] as const;
export type Focus = (typeof focuses)[number];
export type Card = { title: string; focus: string; min: number; detail: string; workout: Workout };
export type Entry = Card & {
  focus: Focus;
  max: number;
  source: 'V2' | 'Stride';
  format: string;
  access: 'plan' | 'preview' | 'coach';
  sessions: Workout[];
};
const secs = (seconds: number, target = 'easy', phase: Step['phase'] = 'work'): Step => ({
  seconds,
  target,
  phase,
});
const mins = (minutes: number, target = 'easy') => secs(60 * minutes, target);
const metres = (metres: number, target = 'easy', phase: Step['phase'] = 'work'): Step => ({
  metres,
  target,
  phase,
});
const walk = (seconds: number) => secs(seconds, 'walk', 'walk');
const jog = (seconds: number) => secs(seconds, 'jog', 'recover');
const back = (m: number) => metres(m, 'jog', 'recover');
const float = (seconds: number) => secs(seconds, 'float', 'work');
const rep = (repeat: number, work: Step, between: Step, includeLastRecovery = false): Block => ({
  repeat,
  work,
  between,
  includeLastRecovery,
});
const sets = (n: number, steps: Block[], between: Step) =>
  Array.from({ length: n }, (_, i) => (i ? [between, ...steps] : steps)).flat();
const surround = (core: Block[], warm = 12, cool = 10): Block[] => [
  secs(60 * warm, 'easy', 'warmup'),
  ...core,
  secs(60 * cool, 'easy', 'cooldown'),
];
const timed = (n: number, len: number, rest: number, effort = 'controlled') =>
  rep(n, mins(len, effort), jog(rest));
const runWalk = (...work: Block[]) => [walk(300), ...work, walk(300)];
const drill = (m: number, name: string) =>
  rep(2, metres(m, name, 'drill'), metres(m, 'walk', 'walk'), true);
const strides = (n: number, s: number, rest: number) => rep(n, secs(s, 'relaxed'), walk(rest));
export const library: Entry[] = [];
// Each handoff row has a fixed, auditable realization or a review-only entry.
// The first and last digit are the inclusive tracks from the V2 crosswalk.
function add(
  id: string,
  range: number,
  focus: Focus,
  format: string,
  title: string,
  detail: string,
  blocks: Block[],
  access: Entry['access'] = 'preview',
  other: Block[][] = [],
) {
  const source = id.startsWith('AS-') ? 'Stride' : 'V2';
  const key = source === 'V2' ? 'RUN-' + id : id;
  const sessions = [blocks, ...other].map((blocks, i): Workout => ({
    id: i ? key + '-' + (i + 1) : key,
    version: 2,
    status: access === 'plan' ? 'approved' : access === 'preview' ? 'fixture' : 'draft',
    blocks,
  }));
  library.push({
    title,
    focus,
    min: Math.floor(range / 10),
    max: range % 10,
    detail,
    workout: sessions[0],
    format,
    access,
    sessions,
    source,
  });
}
add(
  'CAL-01',
  11,
  'Easy',
  'Check',
  'Talk test',
  'Speak in full sentences during the 15 min jog.',
  runWalk(mins(15)),
);
add(
  'CAL-02',
  12,
  'Tempo',
  'Check',
  '12 min steady check',
  'Even effort. Leave enough to jog home.',
  surround([mins(12, 'steady'), walk(180)], 8, 8),
);
add(
  'CAL-03',
  24,
  'Intervals',
  'Assessment',
  'Two-point field test',
  'Maximal testing requires supervision and full recovery. No pace prediction from two points.',
  surround([mins(3, 'test'), mins(25), mins(9, 'test')]),
  'coach',
);
add(
  'CAL-04',
  45,
  'Speed',
  'Assessment',
  'Three-minute maximal test',
  'Supervised testing only. No automatic critical speed estimate.',
  surround([mins(3, 'test'), walk(300)], 15, 12),
  'coach',
);
add(
  'T1-RW-01',
  11,
  'Easy',
  'Run/walk',
  'One minute at a time',
  '8 × 1 min easy jog with 2 min walks.',
  runWalk(rep(8, mins(1), walk(120), true)),
  'plan',
);
add(
  'T1-RW-02',
  11,
  'Easy',
  'Run/walk',
  'Three-minute jogs',
  '6 × 3 min easy with 1 min walks.',
  runWalk(rep(6, mins(3), walk(60), true)),
  'plan',
);
add(
  'T1-RW-03',
  11,
  'Easy',
  'Run/walk',
  'Five-minute jogs',
  '4 × 5 min easy with 1 min walks.',
  runWalk(rep(4, mins(5), walk(60), true)),
  'plan',
);
add(
  'T1-RW-04',
  11,
  'Easy',
  'Run/walk',
  'Ten-minute bridge',
  'Two 10 min jogs and a 3 min finish with 1 min walks.',
  runWalk(rep(2, mins(10), walk(60), true), mins(3)),
  'plan',
);
add(
  'T1-RW-05',
  11,
  'Easy',
  'Continuous',
  'First continuous 22',
  '22 min conversational. Walk as needed.',
  [walk(360), mins(22), walk(360)],
  'plan',
);
add(
  'T1-RW-06',
  11,
  'Easy',
  'Continuous',
  'Settle into 35',
  '35 min conversational between short walks.',
  runWalk(mins(35)),
  'plan',
);
add(
  'BASE-01',
  15,
  'Easy',
  'Recovery',
  'Recovery jog',
  'One gentle outing. Keep conversation easy.',
  [mins(30, 'gentle')],
  'plan',
);
add(
  'BASE-02',
  12,
  'Easy',
  'Continuous',
  'Conversational run',
  'Ease in and slow down for the last few minutes.',
  [mins(35)],
  'plan',
);
add(
  'BASE-03',
  24,
  'Easy',
  'Continuous',
  'Aerobic 50',
  'Relax your pace and keep the effort even.',
  [mins(50)],
  'plan',
);
add(
  'BASE-04',
  45,
  'Easy',
  'Double',
  'Split aerobic day',
  'Separate morning and evening runs. Requires prior doubles, two time windows and a second check.',
  [mins(55)],
  'coach',
  [[mins(30, 'gentle')]],
);
add(
  'BASE-05',
  25,
  'Hills',
  'Rolling',
  'Rolling route',
  'Let pace vary naturally over hills. Keep the effort conversational.',
  surround([mins(42, 'rolling')], 8, 5),
  'plan',
);
add(
  'BASE-06',
  34,
  'Long',
  'Endurance',
  'Midweek medium-long',
  'Continuous aerobic running on familiar terrain.',
  [mins(80)],
  'plan',
);
add(
  'BASE-07',
  45,
  'Long',
  'Endurance',
  'Extended aerobic run',
  '95 min of steady easy running.',
  [mins(95)],
  'plan',
);
add(
  'BASE-08',
  15,
  'Speed',
  'Strides',
  'Pre-race shakeout',
  'Easy running and four relaxed 15 s strides. Walk to recover.',
  surround([mins(12), strides(4, 15, 60)], 5, 3),
  'plan',
);
add(
  'DRL-01',
  12,
  'Speed',
  'Drills',
  'Easy form primer',
  'March, ankle drills and gentle heel flicks. Walk back after each pass.',
  [mins(5), drill(15, 'march'), drill(15, 'ankling'), drill(15, 'heel-flicks')],
);
add(
  'DRL-02',
  24,
  'Speed',
  'Drills',
  'Coordination circuit',
  'Two passes per drill. Walk back and finish with relaxed strides.',
  [
    mins(10),
    ...['a-skip', 'high-knees', 'carioca-left', 'carioca-right', 'side-skip', 'heel-flicks'].map((n) =>
      drill(25, n),
    ),
    strides(2, 15, 60),
  ],
);
add(
  'DRL-03',
  35,
  'Speed',
  'Drills',
  'Elasticity primer',
  'Bounds and hops need prior preparation and a supervised surface.',
  [
    mins(12),
    ...['b-skip', 'straight-leg', 'bounds', 'pogo'].map((name, i) =>
      rep(2, metres([25, 30, 30, 15][i], name, 'drill'), walk(90), true),
    ),
    strides(3, 20, 60),
  ],
  'coach',
);
add(
  'DRL-04',
  35,
  'Speed',
  'Drills',
  'Wicket rhythm',
  'Marker spacing needs a coach. Four measured passes, then two relaxed runs.',
  [
    mins(12),
    rep(4, metres(20, 'wickets', 'drill'), walk(90), true),
    rep(2, metres(40, 'relaxed'), walk(90)),
  ],
  'coach',
);
add(
  'DRL-05',
  45,
  'Hills',
  'Circuit',
  'Uphill coordination circuit',
  'Climb, counted squat jumps, skips and bounds. Counted jumps need a coach and cannot use GPS.',
  [],
  'coach',
);
add(
  'STR-01',
  12,
  'Speed',
  'Strides',
  'Four relaxed pickups',
  '20 min easy, then 4 × 15 s smooth accelerations with walks.',
  surround([mins(20), strides(4, 15, 60)], 5, 5),
  'plan',
);
add(
  'STR-02',
  25,
  'Speed',
  'Strides',
  'Six flat strides',
  'Ease into each 20 s stride. Walk for 80 s between.',
  surround([mins(25), strides(6, 20, 80)], 8, 5),
  'plan',
);
add(
  'STR-03',
  25,
  'Hills',
  'Uphill',
  'Short steep sprints',
  'Full walk-down recovery. Requires prior sprint exposure.',
  surround([mins(25), rep(8, secs(10, 'uphill'), walk(150))], 8, 5),
  'coach',
);
add(
  'STR-04',
  35,
  'Hills',
  'Downhill',
  'Gentle downhill strides',
  'Six 20 s passes on a gentle descent. Requires downhill preparation.',
  surround([mins(28), rep(6, secs(20, 'downhill'), jog(75))], 10, 5),
  'coach',
);
add(
  'STR-05',
  45,
  'Hills',
  'Uphill',
  'Uphill 200s',
  '16 × 200 m uphill with a 200 m jog back. Review hill, footing and exposure.',
  surround([rep(16, metres(200, 'uphill'), metres(200, 'jog-down', 'recover'))], 15, 15),
  'coach',
);
add(
  'FAR-01',
  12,
  'Intervals',
  'Fartlek',
  'Playful changes of pace',
  '6 × 1 min brisk inside an easy run. Take 2 min easy after each.',
  surround([rep(6, mins(1, 'steady'), jog(120), true)], 8, 10),
  'plan',
);
add(
  'FAR-02',
  25,
  'Intervals',
  'Fartlek',
  'Descending fartlek',
  '20 min of continuous changes. Float for the same time after each faster section.',
  surround(
    [90, 60, 30, 15].map((s, i) => rep(i ? 4 : 2, secs(s, 'brisk'), float(s), true)),
    12,
    13,
  ),
  'plan',
);
add(
  'FAR-03',
  35,
  'Intervals',
  'Fartlek',
  'One-minute floats',
  '12 pairs of brisk and steady minutes. Keep moving through the floats.',
  surround([rep(12, mins(1, 'brisk'), float(60), true)], 12, 13),
  'plan',
);
add(
  'FAR-04',
  24,
  'Speed',
  'Fartlek',
  'Short changes',
  '8 × 30 s relaxed and quick with 2½ min of easy running after each.',
  surround([rep(8, secs(30, 'relaxed'), jog(150), true)], 10, 10),
  'plan',
);
add(
  'PRG-01',
  12,
  'Tempo',
  'Progression',
  'Gentle progression',
  'From easy running into 10 min steady without a break.',
  surround([mins(20), mins(10, 'steady')], 5, 5),
  'plan',
);
add(
  'PRG-02',
  24,
  'Tempo',
  'Progression',
  'Three-step progression',
  'Settle, build for 15 min, then 10 min controlled. No stops.',
  surround([mins(20), mins(15, 'steady'), mins(10, 'controlled')], 5, 5),
  'plan',
);
add(
  'PRG-03',
  45,
  'Tempo',
  'Progression',
  'Marathon progression',
  '55 min continuous build around demonstrated marathon effort.',
  surround([mins(20, 'steady'), mins(20, 'marathon'), mins(15, 'controlled')], 10, 10),
);
add(
  'PRG-04',
  24,
  'Tempo',
  'Continuous',
  'Marathon rhythm',
  '35 min at current marathon effort. Rehearse sustainable pacing.',
  surround([mins(35, 'marathon')], 12, 10),
  'plan',
);
for (const [id, range, n, length, rest] of [
  ['01', 12, 3, 4, 120],
  ['02', 23, 4, 6, 90],
  ['03', 24, 10, 3, 60],
  ['04', 24, 5, 6, 60],
  ['05', 24, 3, 10, 90],
  ['06', 34, 3, 12, 90],
] as const) {
  add(
    'NS-' + id,
    range,
    'Tempo',
    'Cruise',
    n + ' × ' + length + ' min cruise',
    rest + ' s easy between. Keep the last effort as smooth as the first.',
    surround([timed(n, length, rest)], 10, id === '01' || id === '02' ? 10 : 12),
    n * length <= 24 ? 'plan' : 'preview',
  );
}
add(
  'NS-07',
  35,
  'Tempo',
  'Cruise',
  '10 × 1 km controlled',
  'Walk for a minute between. High volume requires review.',
  surround([rep(10, metres(1000, 'controlled'), walk(60))], 12, 12),
);
add(
  'NS-08',
  35,
  'Tempo',
  'Cruise',
  '5 × 2 km controlled',
  '75 s easy jog between. High volume requires review.',
  surround([rep(5, metres(2000, 'controlled'), jog(75))], 12, 12),
);
add(
  'NS-09',
  34,
  'Tempo',
  'Ladder',
  '4–8–12–8–4 min ladder',
  'Hold effort even with 90 s jogs between bouts.',
  surround(
    [4, 8, 12, 8, 4].flatMap((n, i) => (i ? [jog(90), mins(n, 'controlled')] : [mins(n, 'controlled')])),
    10,
    12,
  ),
);
add(
  'THR-01',
  24,
  'Tempo',
  'Continuous',
  'Continuous tempo',
  '20 min comfortably hard between an easy start and finish.',
  surround([mins(20, 'tempo')], 12, 13),
  'plan',
);
add(
  'THR-02',
  35,
  'Tempo',
  'Continuous',
  'Extended tempo',
  '30 min uninterrupted. Settle gradually into the effort.',
  surround([mins(30, 'tempo')], 12, 13),
  'plan',
);
add(
  'THR-03',
  24,
  'Intervals',
  'Cruise',
  '6 × 4 min threshold',
  '90 s jog between efforts. Aim for even splits.',
  surround([timed(6, 4, 90, 'tempo')], 12, 12),
  'plan',
);
add(
  'THR-04',
  35,
  'Tempo',
  'Cruise',
  '4 × 1,600 m',
  'Controlled tempo effort with 2 min jogs.',
  surround([rep(4, metres(1600, 'tempo'), jog(120))], 12, 12),
);
add(
  'THR-05',
  24,
  'Tempo',
  'Cruise',
  'Two long tempo reps',
  '2 × 3 km at tempo effort with a 4 min easy jog.',
  surround([rep(2, metres(3000, 'tempo'), jog(240))], 10, 12),
);
add(
  'THR-06',
  35,
  'Tempo',
  'Combination',
  'Tempo into fast 300s',
  '20 min tempo, 4 min jog, then 4 × 300 m with 200 m jogs.',
  surround([mins(20, 'tempo'), jog(240), rep(4, metres(300, 'relaxed'), back(200))], 12, 12),
);
add(
  'THR-07',
  35,
  'Hills',
  'Climb',
  'Continuous uphill tempo',
  'A sustained 25 min climb. Control effort as the gradient changes.',
  surround([mins(25, 'uphill'), mins(5)], 12, 10),
  'plan',
);
const power = (...steps: Block[]) => surround(steps, 12, 13);
add(
  'VO2-01',
  22,
  'Intervals',
  'Reps',
  'Introductory 2 min reps',
  'Five evenly paced efforts with 2 min easy jogs.',
  power(timed(5, 2, 120, 'brisk')),
  'plan',
);
add(
  'VO2-02',
  24,
  'Intervals',
  'Reps',
  'Aerobic power 4 × 3 min',
  'Three-minute easy jogs. Leave room to finish smoothly.',
  power(timed(4, 3, 180, 'fast')),
  'plan',
);
add(
  'VO2-03',
  35,
  'Intervals',
  'Reps',
  '4 × 4 min aerobic efforts',
  'Three-minute easy jogs. Hold the same effort throughout.',
  power(timed(4, 4, 180, 'brisk')),
  'plan',
);
add(
  'VO2-04',
  35,
  'Intervals',
  'Variable',
  'Five fast starts',
  '30 s fast then 2½ min settled, with 3 min jogs between sets.',
  power(...sets(5, [secs(30, 'fast'), secs(150, 'brisk')], jog(180))),
);
add(
  'VO2-05',
  35,
  'Intervals',
  'Track',
  '5 × 1 km at 5K effort',
  'Jog for 2 min between reps. Use current fitness.',
  power(rep(5, metres(1000, '5k'), jog(120))),
  'plan',
);
add(
  'VO2-06',
  35,
  'Intervals',
  'Progression series',
  'Extending 5K rhythm',
  'Three separate sessions of 800 m, 1 km or 1,200 m reps. Reassess between sessions.',
  power(rep(7, metres(800, '5k'), jog(120))),
  'preview',
  [power(rep(6, metres(1000, '5k'), jog(150))), power(rep(5, metres(1200, '5k'), jog(180)))],
);
add(
  'VO2-07',
  25,
  'Intervals',
  'Fartlek',
  'Two sets of short floats',
  '10 × 30 s brisk and 30 s float per set. Jog 3 min between sets.',
  power(...sets(2, [rep(10, secs(30, 'brisk'), float(30), true)], jog(180))),
);
add(
  'VO2-08',
  35,
  'Intervals',
  'Combination',
  'Alternating 1 km and 400 m',
  'Four sets with a minute jog within each and 2 min 15 s between.',
  power(...sets(4, [metres(1000, 'tempo'), jog(60), metres(400, 'fast')], jog(135))),
);
add(
  'VO2-09',
  35,
  'Intervals',
  'Cutdown',
  '1,200–800–400 m cutdown',
  'Two descending sets, finishing faster. Jog 3 min between sets.',
  power(
    ...sets(
      2,
      [metres(1200, '10k'), jog(150), metres(800, '5k'), jog(120), metres(400, 'fast')],
      jog(180),
    ),
  ),
);
add(
  'ANA-01',
  25,
  'Speed',
  'Track',
  '10 × 400 m smooth',
  'Full 400 m recovery jog between relaxed fast laps.',
  power(rep(10, metres(400, 'mile'), back(400))),
);
add(
  'ANA-02',
  25,
  'Speed',
  'Track',
  '10 × 200 m relaxed',
  'Walk or jog 200 m between reps. Keep shoulders loose.',
  surround([rep(10, metres(200, 'relaxed'), back(200))]),
  'plan',
);
add(
  'ANA-03',
  35,
  'Intervals',
  'Track',
  '6 × 600 m at 3K effort',
  'Take 2½ minutes to jog between efforts.',
  surround([rep(6, metres(600, '3k'), jog(150))], 15, 13),
  'plan',
);
add(
  'ANA-04',
  45,
  'Intervals',
  'Combination',
  '3 km, 2 km and six 400s',
  'Two longer efforts lead into quicker track laps. Requires individual review.',
  surround(
    [metres(3000, 'tempo'), jog(240), metres(2000, '10k'), jog(180), rep(6, metres(400, '5k'), jog(75))],
    15,
    13,
  ),
  'coach',
);
add(
  'ANA-05',
  35,
  'Speed',
  'Track',
  'Six quick 300s',
  'Stay relaxed with an easy 300 m jog between reps.',
  surround([rep(6, metres(300, 'relaxed'), back(300))]),
  'plan',
);
add(
  'LR-01',
  11,
  'Long',
  'Endurance',
  'First longer outing',
  '45 min easy between short walks. Take walking breaks as needed.',
  runWalk(mins(45)),
  'plan',
);
add(
  'LR-02',
  22,
  'Long',
  'Endurance',
  'Easy long outing',
  '95 min easy including a gradual start and finish. Practice familiar fueling.',
  [mins(95)],
  'plan',
);
add(
  'LR-03',
  24,
  'Long',
  'Fast finish',
  'Long run with a smooth finish',
  '80 min easy, 20 min at current marathon effort, then 5 min easy.',
  [mins(80), mins(20, 'marathon'), mins(5)],
);
add(
  'LR-04',
  34,
  'Long',
  'Combination',
  'Two marathon stretches',
  '40 min easy before two 25 min stretches separated by 10 min easy.',
  surround([mins(25), timed(2, 25, 600, 'marathon')], 15, 15),
);
add(
  'LR-05',
  35,
  'Long',
  'Fartlek',
  'Long run with pickups',
  '60 min easy, 10 pairs of 90 s brisk and float, then a steady finish.',
  [mins(60), rep(10, secs(90, 'brisk'), float(90), true), mins(25, 'steady'), mins(5)],
);
add(
  'LR-06',
  45,
  'Long',
  'Alternation',
  'Marathon blocks and floats',
  'Three 5 km stretches with 1 km active floats. High-volume specialist session.',
  surround([mins(35), rep(3, metres(5000, 'marathon'), metres(1000, 'float'), true)], 10, 10),
  'coach',
);
add(
  'LR-07',
  55,
  'Long',
  'Endurance',
  'Peak marathon rehearsal',
  '32 km steady plus 3 km to start and 2 km to finish. Requires individual review.',
  [metres(3000, 'easy', 'warmup'), metres(32000, 'steady'), metres(2000, 'easy', 'cooldown')],
  'coach',
);
add(
  'DBL-01',
  45,
  'Tempo',
  'Double',
  'Two threshold sessions',
  'Separate 2 km and 1 km sessions require specific preparation and supervision.',
  surround([rep(5, metres(2000, 'controlled'), jog(60))], 12, 12),
  'coach',
  [surround([rep(10, metres(1000, 'controlled'), jog(60))], 12, 12)],
);
add(
  'DBL-02',
  45,
  'Tempo',
  'Double',
  'Threshold and short reps',
  'Separate 3 km and 400 m sessions. No automatic second session.',
  surround([rep(4, metres(3000, 'controlled'), jog(75))], 12, 12),
  'coach',
  [surround([rep(20, metres(400, 'controlled'), secs(30, 'stand', 'recover'))], 12, 12)],
);
add(
  'DBL-03',
  55,
  'Long',
  'Double',
  'Marathon special block',
  'Separate fueled sessions require specialist review and a recovery check.',
  [metres(3000), metres(10000, 'steady'), metres(12000, 'marathon'), metres(3000)],
  'coach',
  [[metres(3000), rep(10, metres(1000, 'brisk'), jog(120)), metres(3000)]],
);

// Coverage missing from V2. Plain running is a single continuous step.
for (const n of [10, 15, 20, 25, 40, 45, 60]) {
  add(
    'AS-E' + n,
    n <= 25 ? 15 : 25,
    'Easy',
    'Continuous',
    n + ' min easy',
    'Run at a comfortable conversational effort. Walk if needed.',
    [mins(n)],
    'plan',
  );
}
for (const km of [2, 3, 4, 5, 6, 7, 8, 10, 12]) {
  add(
    'AS-K' + km,
    km <= 3 ? 15 : 25,
    'Easy',
    'Continuous',
    km + ' km easy',
    'A single relaxed run. Let pace follow the terrain.',
    [metres(km * 1000)],
    'plan',
  );
}
for (const km of [5, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32]) {
  add(
    'AS-L' + km,
    km <= 6 ? 15 : km <= 16 ? 25 : km <= 26 ? 35 : 45,
    'Long',
    'Endurance',
    km + ' km long run',
    km >= 14
      ? 'Keep the effort conversational and rehearse familiar race fueling.'
      : 'Easy throughout. Keep the finish relaxed.',
    [metres(km * 1000, 'endurance')],
    'plan',
  );
}
for (const min of [30, 40, 50, 60, 70, 90, 110, 130]) {
  add(
    'AS-T' + min,
    min <= 40 ? 15 : min <= 90 ? 25 : 35,
    'Long',
    'Endurance',
    min + ' min long run',
    'Run by time on a familiar route. Keep the whole outing easy.',
    [mins(min, 'endurance')],
    'plan',
  );
}
add(
  'AS-WALK',
  15,
  'Easy',
  'Walk',
  'Short walk',
  'Stay comfortable throughout. Stop early if needed.',
  [walk(600)],
  'plan',
);
add(
  'AS-WR',
  15,
  'Easy',
  'Run/walk',
  'Short run/walk',
  'Four one-minute jogs with easy walks, starting and finishing on foot.',
  [walk(180), rep(4, mins(1), walk(90)), walk(180)],
  'plan',
);
add(
  'AS-LOOP',
  15,
  'Easy',
  'Run/walk',
  'Relaxed walk breaks',
  'Jog 5 min, walk a minute, then jog another 5 min. Walk to start and finish.',
  [walk(120), mins(5), walk(60), mins(5), walk(120)],
  'plan',
);
add(
  'AS-ROLL',
  25,
  'Hills',
  'Rolling',
  'Easy rolling 5 km',
  'Maintain easy effort over gentle rises. Ignore pace uphill.',
  [metres(5000, 'rolling')],
  'plan',
);
add(
  'AS-HILL',
  25,
  'Hills',
  'Uphill',
  'Six short climbs',
  'Run 100 m uphill smoothly. Jog back down for 100 m after each climb.',
  surround([rep(6, metres(100, 'uphill'), metres(100, 'jog-down', 'recover'), true)], 12, 8),
  'plan',
);
add(
  'AS-CLIMB',
  25,
  'Hills',
  'Climb',
  'Sustained climb',
  'Ten minutes uphill at a controlled effort. Take the descent easily.',
  surround([mins(10, 'uphill')], 12, 10),
  'plan',
);
add(
  'AS-STRIDE',
  25,
  'Speed',
  'Strides',
  'Easy run and four strides',
  '20 min easy before four smooth 80 m strides with 100 m walks.',
  [mins(20), rep(4, metres(80, 'relaxed'), metres(100, 'walk', 'walk')), mins(5)],
  'plan',
);
add(
  'AS-SHORT',
  25,
  'Speed',
  'Strides',
  'Short tune-up',
  'Four relaxed 15 s accelerations after an easy start. Walk between.',
  surround([strides(4, 15, 75)], 10, 5),
  'plan',
);
add(
  'AS-MILE',
  35,
  'Speed',
  'Track',
  'Mile rhythm · 6 × 200 m',
  'Use current mile effort with 200 m jogs. Finish relaxed.',
  surround([rep(6, metres(200, 'mile'), back(200))]),
  'plan',
);
add(
  'AS-3K',
  35,
  'Speed',
  'Track',
  '3K rhythm · 6 × 400 m',
  'Use current 3K effort with 300 m jogs.',
  surround([rep(6, metres(400, '3k'), back(300))]),
  'plan',
);
add(
  'AS-5K',
  35,
  'Intervals',
  'Track',
  '5K rhythm · 4 × 800 m',
  'Run at current 5K effort and jog 400 m between.',
  surround([rep(4, metres(800, '5k'), back(400))]),
  'plan',
);
add(
  'AS-LAPS',
  25,
  'Intervals',
  'Track',
  '6 × 400 m at 5K effort',
  'Jog 200 m between laps. Keep every rep controlled.',
  surround([rep(6, metres(400, '5k'), back(200))]),
  'plan',
);
add(
  'AS-10K',
  35,
  'Intervals',
  'Cruise',
  '10K rhythm · 3 × 1 mile',
  'One true mile per effort. Jog 3 min between at conversational effort.',
  surround([rep(3, metres(MILE, '10k'), jog(180))]),
  'plan',
);
add(
  'AS-10SHORT',
  25,
  'Intervals',
  'Cruise',
  '3 × 1 km at 10K effort',
  'Run smoothly with a 2 min jog between efforts.',
  surround([rep(3, metres(1000, '10k'), jog(120))], 10, 8),
  'plan',
);
add(
  'AS-10FLOW',
  35,
  'Intervals',
  'Alternation',
  'Continuous 10K alternations',
  'Three 1 km stretches at 10K effort linked by 500 m steady floats.',
  surround([rep(3, metres(1000, '10k'), metres(500, 'float'))], 10, 8),
  'plan',
);
add(
  'AS-HALF',
  35,
  'Tempo',
  'Continuous',
  'Half marathon rhythm',
  '5 km continuous at current half marathon effort. Keep the opening controlled.',
  surround([metres(5000, 'half')]),
  'plan',
);
add(
  'AS-MP',
  25,
  'Tempo',
  'Continuous',
  'Marathon effort · 20 min',
  'Settle into sustainable marathon effort. No acceleration at the end.',
  surround([mins(20, 'marathon')], 10, 8),
  'plan',
);
add(
  'AS-TEMPO',
  25,
  'Tempo',
  'Continuous',
  'Short tempo',
  '12 min comfortably hard with an easy start and finish.',
  surround([mins(12, 'tempo')], 10, 8),
  'plan',
);
add(
  'AS-BUILD',
  25,
  'Tempo',
  'Progression',
  'Progressive 6 km',
  'Move from 3 km easy to 2 km steady and 1 km controlled. Jog home easily.',
  [metres(3000), metres(2000, 'steady'), metres(1000, 'controlled'), mins(5, 'gentle')],
  'plan',
);
add(
  'AS-NEG',
  35,
  'Long',
  'Progression',
  'Progressive long run',
  '10 km conversational, 3 km steady, 1 km easy. No stops.',
  [metres(10000), metres(3000, 'steady'), metres(1000, 'gentle')],
  'plan',
);
add(
  'AS-FIRST',
  15,
  'Easy',
  'Run/walk',
  'First jogs',
  'Start and finish walking. Three relaxed 30 s jogs with walking breaks.',
  [walk(180), rep(3, secs(30), walk(75)), walk(180)],
  'plan',
);
add(
  'AS-BRIDGE',
  15,
  'Easy',
  'Run/walk',
  'Easy jogs with walk breaks',
  'Six one-minute jogs with 90 s walks. Walk to start and finish.',
  [walk(180), rep(6, mins(1), walk(90), true), walk(180)],
  'plan',
);
add(
  'AS-EIGHT',
  25,
  'Tempo',
  'Continuous',
  'Short steady finish',
  'Run easily for 12 min, settle into 8 min steady and ease off for 5 min.',
  [mins(12), mins(8, 'steady'), mins(5)],
  'plan',
);
add(
  'AS-MPRO',
  35,
  'Tempo',
  'Progression',
  'Build to marathon rhythm',
  'Run 15 min easy and 5 min steady, then 12 min at marathon effort. Ease off for 8 min.',
  [mins(15), mins(5, 'steady'), mins(12, 'marathon'), mins(8, 'gentle')],
  'plan',
);
add(
  'AS-RHYTHM',
  25,
  'Speed',
  'Strides',
  'Light strides',
  'Start easy. Three relaxed 12 s strides with full walking breaks. Finish easy.',
  surround([strides(3, 12, 75)], 8, 5),
  'plan',
);
export const byId = new Map(library.map((c) => [c.workout.id, c]));
