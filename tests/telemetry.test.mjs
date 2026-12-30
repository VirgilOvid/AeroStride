import test from 'node:test';
import assert from 'node:assert/strict';
import { adjustedPace, profile, paceSeconds, splitTime } from '../core/telemetry.ts';
test('Positions match a GPX segment, never a distant path or an unlocated sketch', () => {
  const geo = [0, 0.001, 0.002, 0.003].map((lat) => ({ lat, lon: 0 }));
  const route = profile({ geo, elev: [100, 100, 105, 110] });
  assert.equal(profile({ elev: [1, 2] }), null);
  assert.equal(route.match({ lat: 0, lon: 1 }, 0), null);
  const start = route.match(geo[0], 0);
  assert.ok(start.remaining > 330 && start.remaining < 340);
  assert.ok(start.climb.grade > 0.03);
  assert.equal(profile({ geo, elev: [] }).match(geo[2], 222).grade, null);
  const middle = route.match({ lat: 0.0015, lon: 0 }, 170);
  assert.ok(Math.abs(middle.remaining - route.total / 2) < 0.01);
  assert.ok(adjustedPace(0.3, middle.grade) < 0.3);
  assert.equal(adjustedPace(0.3, null), null);
  assert.equal(adjustedPace(0.3, 0.27), null);
  assert.equal(adjustedPace(0.3, 0), 0.3);
});
test('Lap time uses active boundaries. Missing movement suppresses pace.', () => {
  const split = { activeMs: 145000, mm: 475000 };
  assert.equal(splitTime(split, { activeMs: 25000, mm: 75000 }).pace, 0.3);
  assert.equal(splitTime({ ...split, uncertain: true }).pace, null);
  assert.equal(paceSeconds('4:06'), 246);
  assert.equal(paceSeconds('4:60'), null);
  assert.equal(paceSeconds('4'), null);
});
