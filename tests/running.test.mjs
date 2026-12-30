import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { native } from '../scripts/replay.mjs';
import {
  byId,
  library,
  focuses,
  runningPlan,
  compile,
  cost,
  compileManual,
  MILE,
  epoch,
} from '../core/index.ts';
import { initial, add, samples, dow, manual } from '../mobile/model.ts';
const today = '2026-12-30';
const p = initial(today),
  rows = samples(today);
const dose = (id) => compile(byId.get(id).workout, { fixtures: true });
const plan = (patch = {}, history = rows, agenda = {}) =>
  runningPlan(today, { ...p, ...patch }, history, agenda);
const filled = (r) => r.days.filter((x) => x.primary);
const keys = (r) => filled(r).filter((x) => x.role === 'Quality');
const ids = (r) => filled(r).map((d) => d.primary.card.workout.id);

test('All source rows and track bounds reconcile. Only reviewed sessions compile for planning.', () => {
  const read = (name) =>
    readFileSync('docs/handoff/' + name + '.csv', 'utf8')
      .trim()
      .split(/\r?\n/)
      .slice(1)
      .map((x) => x.split(','));
  const cross = read('crosswalk');
  assert.equal(cross.length, 76);
  assert.equal(library.length, byId.size);
  assert.deepEqual(new Set(cross.map((x) => x[0])), new Set(read('workouts').map((x) => x[0])));
  assert.deepEqual(
    new Set(cross.map((x) => x[0])),
    new Set(library.filter((c) => c.source === 'V2').map((c) => c.workout.id)),
  );
  assert.deepEqual(focuses, ['Easy', 'Long', 'Tempo', 'Intervals', 'Hills', 'Speed']);
  for (const [id, min, max, low, high] of cross) {
    const c = byId.get(id);
    assert.deepEqual([c.min, c.max], [+min, +max], id);
    if (c.access !== 'plan') assert.throws(() => compile(c.workout));
    if (c.access === 'coach') assert.throws(() => dose(id));
    else if (!dose(id).fixedMm)
      assert.ok(dose(id).fixedMs >= +low * 60000 && dose(id).fixedMs <= +high * 60000, id);
  }
  const wires = library
    .filter((c) => c.access !== 'coach')
    .flatMap((c) => c.sessions.map((w) => compile(w, { fixtures: c.access === 'preview' }).wire));
  assert.equal(native('catalog', ...wires), String(wires.length));
});

test('Executable running semantics include floats, real miles, walks, steady runs and between-only recovery', () => {
  assert.equal(dose('AS-K5').steps.length, 1);
  assert.equal(dose('AS-L16').fixedMm, 16000000);
  assert.deepEqual(
    dose('AS-BUILD').steps.map((s) => s.target),
    ['easy', 'steady', 'controlled', 'gentle'],
  );
  assert.equal(dose('RUN-T1-RW-02').fixedMs, 34 * 60000);
  assert.equal(dose('RUN-NS-03').fixedMs, 61 * 60000);
  assert.deepEqual(
    dose('RUN-NS-04')
      .steps.filter((s) => s.phase === 'recover')
      .map((x) => x.seconds),
    [60, 60, 60, 60],
  );
  assert.equal(dose('AS-10K').fixedMm, MILE * 3000);
  assert.equal(
    dose('AS-10FLOW').steps.filter((s) => s.target === 'float' && s.phase === 'work').length,
    2,
  );
  assert.equal(
    dose('RUN-FAR-02')
      .steps.filter((s) => s.phase === 'work')
      .reduce((n, s) => n + s.seconds, 0),
    1200,
  );
  assert.equal(byId.get('RUN-VO2-06').sessions.length, 3);
  for (const id of ['RUN-BASE-04', 'RUN-DBL-01', 'RUN-DBL-02', 'RUN-DBL-03']) {
    assert.equal(byId.get(id).sessions.length, 2);
    assert.ok(byId.get(id).sessions.every((w) => w.status === 'draft'));
  }
  assert.equal(compileManual(manual(4, 400, true, 200, true).workout).fixedMm, 2200000);
  assert.equal(compileManual(manual(1, 1500, false, 200, true).workout).steps.length, 1);
});

test('Every 4–30 week window, five levels, limits, rest, taper, rolling frequency, honest substitutions', () => {
  for (let weeks = 4; weeks <= 30; weeks++)
    for (let level = 1; level <= 5; level++) {
      const input = {
        ...p,
        weeks,
        event: add(today, weeks * 7),
        metres: 10000,
        experience: level,
        caps: [50, 0, 50, 65, 0, 75, 95],
        hills: weeks % 2 === 0,
      };
      const r = runningPlan(today, input, rows, {}, { verifiedEventLevel: level });
      assert.equal(r.runner.level, level);
      assert.equal(r.days.length, weeks * 7);
      assert.equal(r.days.at(-1).day, add(input.event, -1));
      assert.equal(r.days.at(-1).role, 'Rest');
      assert.equal(r.days.at(-1).phase, 'Taper');
      assert.ok(filled(r).length > 0);
      const budget = new Map();
      const charge = (d, m) => {
        const week = add(d, -dow(d));
        budget.set(week, (budget.get(week) ?? 0) + m);
        assert.ok(budget.get(week) <= r.ceiling, week);
      };
      for (const row of rows.filter((row) => row.day >= add(today, -dow(today))))
        charge(row.day, row.metres);
      for (const [i, d] of r.days.entries()) {
        const window = r.days.slice(i, i + 7);
        assert.ok(window.filter((s) => s.primary).length <= input.days);
        for (const role of ['Long', 'Quality'])
          assert.ok(window.filter((s) => s.role === role).length <= 1);
        if (!d.primary) {
          assert.deepEqual(d.alternatives, []);
          continue;
        }
        if (d.role === 'Long') assert.ok(input.long.includes(dow(d.day)));
        if (d.role !== 'Easy')
          assert.ok(r.days.slice(i + 1, i + 3).every((x) => ['Rest', 'Easy'].includes(x.role)));
        if (level === 1) assert.ok(!r.days[i + 1]?.primary && d.role !== 'Quality');
        if (d.phase === 'Cutback') assert.notEqual(d.role, 'Quality');
        const a = d.primary;
        assert.ok(a.seconds <= input.caps[dow(d.day)] * 60);
        assert.ok(a.metres <= r.runner.longest30M * 1.1);
        charge(d.day, a.metres);
        if (i >= 30) assert.ok(d.review);
        const cards = [a.card, ...d.alternatives.map((x) => x.card)];
        assert.ok(cards.length <= 3);
        assert.equal(
          new Set(cards.map((c) => compile(c.workout).wire.split(';').slice(1).join(';'))).size,
          cards.length,
        );
        for (const c of cards) {
          assert.equal(c.access, 'plan');
          assert.ok(c.min <= level && c.max >= level);
          const b = cost(c, (1000 / 310) * 0.78, (1000 / 310) * 1.18);
          assert.ok(b.metres <= a.metres && b.seconds <= a.seconds && b.work <= a.work);
        }
      }
    }
});

test('Event emphasis changes. Goal pace cannot confer fitness. Easy volume dominates the sample.', () => {
  for (const [metres, id] of [
    [MILE, 'AS-MILE'],
    [3000, 'AS-3K'],
    [5000, 'AS-5K'],
    [10000, 'AS-10K'],
    [21097.5, 'AS-HALF'],
    [42195, 'AS-MP'],
  ]) {
    const r = plan({ metres });
    assert.ok(ids(r).includes(id), id);
    assert.deepEqual(ids(plan({ metres, seconds: 1 })), ids(r));
    assert.ok(keys(r).length < filled(r).length / 4);
    assert.ok(
      filled(r).filter((d) => compile(d.primary.card.workout).steps.length === 1).length >
        filled(r).length * 0.6,
    );
    assert.equal(r.days[0].alternatives.length, 2);
  }
  assert.ok(keys(plan({ hills: true })).some((x) => x.primary.card.focus === 'Hills'));
  assert.ok(!keys(plan()).some((x) => x.primary.card.focus === 'Hills'));
  assert.equal(keys(plan({ structured: false })).length, 0);
  assert.equal(plan({ experience: 5 }).runner.level, 3);
});

test('New runners, interrupted history, uncertain distance, missed days and manual reservations', () => {
  const noRuns = plan({ metres: 5000, experience: 5, reported: 0 }, []);
  assert.equal(noRuns.runner.level, 1);
  assert.deepEqual([...new Set(ids(noRuns))], ['AS-WALK']);
  assert.equal(
    keys(
      plan(
        {},
        rows.map((x) => ({ ...x, sport: 'ride' })),
      ),
    ).length,
    0,
  );
  const walks = [2, 4].map((n) => ({
    ...rows[0],
    id: String(n),
    day: add(today, -n),
    metres: 850,
    activeMs: 600000,
    workoutId: 'AS-WALK',
  }));
  assert.ok(ids(plan({ reported: 0, metres: 5000 }, walks)).includes('AS-FIRST'));
  assert.ok(!ids(plan({ reported: 0, metres: 5000 }, walks)).includes('AS-WR'));
  assert.equal(
    keys(
      plan(
        {},
        rows.filter((a) => a.day < add(today, -9)),
      ),
    ).length,
    0,
  );
  assert.equal(filled(plan({ cleared: false })).length, 0);
  assert.equal(filled(plan({ caps: Array(7).fill(0), long: [] })).length, 0);
  assert.equal(filled(plan({ limit: 100 })).length, 0);
  assert.equal(
    plan(
      {},
      rows.map((a, i) => (i ? a : { ...a, unknownMs: 100 })),
    ).days[0].primary,
    undefined,
  );
  assert.equal(
    plan(
      {},
      rows.map((a, i) => (i ? a : { ...a, finished: false })),
    ).days[0].primary,
    undefined,
  );
  assert.match(plan({ weeks: 4, event: add(today, 28) }, []).warning, /later date/);
  const d = keys(plan())[0].day;
  const r = plan({}, rows, { [d]: { id: 'manual', card: manual(4, 400, true, 90) } });
  assert.ok(!r.days.find((x) => x.day === d).primary);
  assert.ok(!keys(r).some((x) => Math.abs(epoch(x.day) - epoch(d)) < 7));
  const after = runningPlan(add(today, 1), p, rows);
  assert.ok(!after.days[0].primary);
  assert.equal(after.days.at(-1).day, add(p.event, -1));
});

test('Progressive long runs count as quality too and never stack with a second effort', () => {
  const history = rows.map((a) => ({ ...a, metres: a.metres * 1.3, activeMs: a.activeMs * 1.3 }));
  const r = plan({ reported: 55000, limit: 55000, caps: Array(7).fill(120) }, history);
  const mixed = filled(r).find((d) => d.primary.card.workout.id === 'AS-NEG');
  assert.equal(mixed?.role, 'Long');
  assert.ok(keys(r).every((x) => Math.abs(epoch(x.day) - epoch(mixed.day)) >= 7));
});
