import { createServer } from 'node:http';
import { createHmac, randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { routeClient } from '../core/routing.ts';

const accountURL = 'https://accounts-production-4ac6ff4e.up.railway.app/v1/account';
const point = (p) =>
  Array.isArray(p) &&
  p.length === 2 &&
  p.every(Number.isFinite) &&
  Math.abs(p[0]) <= 180 &&
  Math.abs(p[1]) <= 85;
function valid(b) {
  if (!b || typeof b !== 'object') return false;
  if (Array.isArray(b.points))
    return (
      Object.keys(b).length === 1 &&
      b.points.length >= 2 &&
      b.points.length <= 30 &&
      b.points.every(point)
    );
  return (
    Object.keys(b).every((k) => ['origin', 'metres', 'variant'].includes(k)) &&
    point(b.origin) &&
    Number.isInteger(b.metres) &&
    b.metres >= 500 &&
    b.metres <= 100000 &&
    (b.variant === undefined ||
      (Number.isInteger(b.variant) && b.variant >= 0 && b.variant <= 9999))
  );
}

export function routingServer({
  key = process.env.ORS_API_KEY?.trim(),
  request = fetch,
  now = Date.now,
} = {}) {
  const client = key && routeClient({ key, request, now });
  const salt = randomBytes(32);
  // One process per provider key. Bound concurrent work and account lookups separately from ORS.
  let active = 0,
    checks = [];
  const server = createServer(
    { maxHeaderSize: 8192, requestTimeout: 10000, headersTimeout: 8000 },
    async (req, res) => {
      const send = (status, data) => {
        res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify(data));
      };
      if (req.method === 'GET' && req.url === '/healthz')
        return send(200, { ok: true, configured: !!client });
      if (req.method !== 'POST' || req.url !== '/v1/routes')
        return send(404, { error: 'Unknown endpoint' });
      if (!client) return send(503, { error: 'Routes are not configured' });
      const auth = req.headers.authorization;
      if (!/^Bearer [\w-]{43}$/.test(auth ?? '')) return send(401, { error: 'Sign in to Aero' });
      if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? ''))
        return send(415, { error: 'Expected JSON' });
      const n = Number(req.headers['content-length']);
      if (!Number.isSafeInteger(n) || n < 1 || n > 4096)
        return send(413, { error: 'Invalid request size' });
      const t = now();
      checks = checks.filter((at) => t - at < 60000);
      if (active >= 8 || checks.length >= 80) return send(429, { error: 'Busy' });
      active++;
      try {
        let body;
        try {
          const parts = [];
          for await (const chunk of req) parts.push(chunk);
          body = JSON.parse(Buffer.concat(parts).toString('utf8'));
        } catch {
          return send(400, { error: 'Invalid JSON' });
        }
        if (!valid(body)) return send(400, { error: 'Invalid route' });
        checks.push(now());
        const account = await request(accountURL, {
          headers: { Authorization: auth },
          redirect: 'error',
          signal: AbortSignal.timeout(5000),
        });
        if (!account.ok) {
          await account.body?.cancel();
          return send([401, 403].includes(account.status) ? 401 : 503, {
            error: 'Account verification failed',
          });
        }
        const { email } = await account.json();
        if (!email || typeof email !== 'string') return send(502, { error: 'Account unavailable' });
        const owner = createHmac('sha256', salt).update(email.toLowerCase()).digest('hex');
        if (res.destroyed) return;
        const route = body.points
          ? await client.path(owner, body.points)
          : await client.loop(owner, body.origin, body.metres, body.variant);
        send(200, route);
      } catch (e) {
        if (e.message === 'route quota') return send(429, { error: 'Route limit reached' });
        if (e.message?.startsWith('No close loop'))
          return send(422, { error: 'Try another distance' });
        send(502, { error: 'Routing unavailable' });
      } finally {
        active--;
      }
    },
  );
  server.maxConnections = 64;
  return server;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = routingServer().listen(Number(process.env.PORT || 8080), '0.0.0.0');
  process.once('SIGTERM', () => server.close());
}
