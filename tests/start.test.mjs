import test from 'node:test';
import assert from 'node:assert/strict';
import { initial, samples, add, manual } from '../mobile/model.ts';
import { runningPlan } from '../core/running.ts';
import { runningHistory, baseline, mergeRuns } from '../core/history.ts';
import { editError } from '../core/edits.ts';
const now = '2026-12-30',
  pr = {
    ...initial(now),
    metres: 10000,
    seconds: 3000,
    experience: 4,
    days: 5,
    reported: 40000,
    limit: 50000,
  };
const output = (p, h = []) => runningPlan(now, p, h);
const scheduled = (r) => r.days.filter((d) => d.primary);

test('A fresh runner reporting 40 km gets a varied easy start, without fabricated performance or hard work', () => {
  for (const metres of [10000, 21097.5]) {
    const r = output({ ...pr, metres });
    assert.equal(r.runner.observedWeeklyM, null);
    assert.equal(r.runner.level, 2);
    assert.equal(r.runner.doublesEligible, false);
    assert.equal(r.provisional, true);
    assert.equal(scheduled(r).length, 36);
    assert(
      scheduled(r).every(
        (d) => d.role === 'Easy' && d.primary.work === 0 && d.primary.card.format === 'Continuous',
      ),
    );
    assert(new Set(scheduled(r).map((d) => d.primary.card.title)).size >= 3);
    assert.deepEqual(
      scheduled(r).map((d) => d.primary.card.title),
      scheduled(output({ ...pr, metres, seconds: 1500 })).map((d) => d.primary.card.title),
    );
  }
  const poor = samples(now).map((r) => ({ ...r, unknownMs: 10 }));
  assert.equal(output(pr, poor).runner.level, 1);
  assert.equal(output(pr, poor).provisional, false);
  assert.equal(
    output(
      pr,
      samples(now).filter((a) => a.day < add(now, -8)),
    ).provisional,
    false,
  );
});

test('Only completed running evidence counts. Keep distinct sessions and drop cross-source copies.', () => {
  const input = samples(now).map((a, i) => ({
    id: 'i' + i,
    type: 'Run',
    start_date_local: a.day + 'T06:00:00',
    start_date: a.day + 'T11:00:00Z',
    moving_time: a.activeMs / 1000,
    distance: a.metres,
  }));
  const first = input[0];
  const copy = (patch) => ({ ...first, id: 'copy', ...patch });
  const a = runningHistory(
    [
      ...input,
      first,
      copy({ type: 'Ride' }),
      copy({ type: 'Walk' }),
      copy({ source: 'STRAVA' }),
      copy({ moving_time: null }),
      copy({ start_date_local: '2026-11-25' }),
      copy({ start_date_local: '2027-01-05' }),
      copy({ start_date_local: 'bad' }),
    ],
    now,
  );
  assert.equal(a.length, 16);
  assert.equal(baseline(a, now).sufficient, true);
  assert.equal(baseline(a, now).weekly, 42000);
  assert.equal(mergeRuns(samples(now), a).length, 16);
  const b = runningHistory(
    [first, copy({ start_date: first.start_date.replace('11:', '16:') })],
    now,
    'TCX',
  );
  assert.equal(mergeRuns([], a.concat(b)).length, 17);
  assert.equal(baseline(a.slice(0, 3), now).sufficient, false);
  assert.equal(output(pr, a).runner.level, 3);
  assert(scheduled(output(pr, a)).some((d) => d.role === 'Quality'));
});

test('A plan can be paused, skipped, moved and resumed while retaining completed data and safety checks', () => {
  const h = samples(now),
    snapshot = structuredClone(h);
  const r = output(pr, h),
    day = scheduled(r)[0].day;
  assert.equal(scheduled(output({ ...pr, paused: true }, h)).length, 0);
  assert.equal(
    output({ ...pr, skipped: [day] }, h).days.find((d) => d.day === day).reason,
    'Skipped',
  );
  assert.equal(
    output({ ...pr, skipped: [] }, h).days.find((d) => d.day === day).primary.card.title,
    r.days.find((d) => d.day === day).primary.card.title,
  );
  const card = manual(1, 1200, false, 0);
  assert.match(editError(now, { ...pr, paused: true }, h, {}, day, card), /unavailable/);
  assert.match(editError(now, pr, h, {}, add(pr.event, -1), card), /race/);
  assert.match(editError(now, pr, h, {}, add(now, -1), card), /inside/);
  assert.equal(editError(now, pr, h, {}, add(now, 10), card), '');
  const agenda = { [add(now, 10)]: { id: 'moved', card } };
  assert.equal(runningPlan(now, pr, h, agenda).days[10].primary, undefined);
  assert.match(editError(now, pr, h, agenda, add(now, 10), card), /already/);
  assert.deepEqual(h, snapshot);
});

test('Non-race programs have no event-specific phases or forced race-day training', () => {
  for (const mode of ['base', 'fitness', 'start', 'return']) {
    const r = output({ ...pr, mode, metres: 5000, seconds: 0, reported: 0, experience: 1 });
    assert(!r.title.includes('5K'));
    assert(!r.days.some((d) => d.phase === 'Taper' || d.phase === 'Race specific'));
    assert(scheduled(r).length > 0);
  }
});
