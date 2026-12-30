import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { routingServer } from '../server/routes.mjs';

const token = 'Bearer ' + 'a'.repeat(43),
  pts = [
    [-78, 38],
    [-78, 38.01],
  ];
async function fixture(t, key = 'provider') {
  const calls = [];
  const server = routingServer({
    key,
    request: async (url, init) => {
      calls.push(url);
      assert.equal(init.redirect, 'error');
      if (url.startsWith('https://accounts-production-4ac6ff4e.up.railway.app/v1/account')) {
        assert.equal(init.body, undefined);
        return init.headers.Authorization === token
          ? Response.json({ email: 'test@example.org' })
          : new Response(null, { status: 401 });
      }
      assert.equal(
        url,
        'https://api.heigit.org/openrouteservice/v2/directions/foot-walking/geojson',
      );
      assert.equal(init.headers.Authorization, 'provider');
      const data = JSON.parse(init.body);
      assert.deepEqual(data.coordinates, data.options ? [pts[0]] : pts);
      if (data.options) assert.equal(data.options.round_trip.seed, 70);
      return Response.json({
        features: [
          {
            geometry: { type: 'LineString', coordinates: [...pts, pts[0]] },
            properties: { summary: { distance: 2000 }, ascent: 22 },
          },
        ],
      });
    },
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port;
  const post = (body, auth = token) =>
    fetch(base + '/v1/routes', {
      method: 'POST',
      headers: { Authorization: auth, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  return { post, calls, base };
}
test('routing health is distinct from provider configuration', async (t) => {
  const { base, calls, post } = await fixture(t, '');
  assert.deepEqual(await (await fetch(base + '/healthz')).json(), { ok: true, configured: false });
  assert.equal((await post({ points: pts })).status, 503);
  assert.equal(calls.length, 0);
});
test('route service rejects malformed input and refuses expired sessions before directions', async (t) => {
  const { post, calls } = await fixture(t);
  for (const body of [
    { points: [pts[0]] },
    { points: [[0, 91], pts[0]] },
    { points: pts, health: 1 },
    { origin: pts[0], metres: 3 },
    { points: Array(3000).fill(pts[0]) },
  ]) {
    assert.ok([400, 413].includes((await post(body)).status));
  }
  assert.equal((await post({ points: pts }, 'bad')).status, 401);
  assert.equal(calls.length, 0);
  assert.equal((await post({ points: pts }, 'Bearer ' + 'b'.repeat(43))).status, 401);
  assert.equal(calls.length, 1);
});
test('routing isolates credentials and respects an account budget across requests', async (t) => {
  const { post, calls } = await fixture(t);
  for (let i = 0; i < 20; i++) {
    const res = await post(i ? { points: pts } : { origin: pts[0], metres: 2000, variant: 1 });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const data = await res.json();
    assert.equal(data.ascentM, 22);
    assert.doesNotMatch(JSON.stringify(data), /Bearer|test@example/);
  }
  assert.equal((await post({ points: pts })).status, 429);
  assert.equal(calls.length, 41);
});
