import { useState } from 'react';
import { ROUTE_LOOPS, park } from './illustrations';
import { distance } from './model';
import { CTA, Switch, Stats } from './widgets';
export type Route = {
  name: string;
  distKm: number;
  pts: number[][];
  geo?: Fix[];
  elev: number[];
  gainM: number | null;
  source: 'sample' | 'sketch' | 'gpx';
};
export type Fix = { lat: number; lon: number; gap: boolean };
export const sample: Route = { ...ROUTE_LOOPS[8][0], source: 'sample' };
function project(points: Fix[]) {
  const c = Math.cos((points[0].lat * Math.PI) / 180);
  const x = points.map((p) => p.lon * c),
    y = points.map((p) => -p.lat);
  const left = Math.min(...x),
    top = Math.min(...y),
    w = Math.max(...x) - left,
    h = Math.max(...y) - top;
  const k = Math.min(340 / (w || 0.000001), 276 / (h || 0.000001));
  return points.map((_, i) => [195 + (x[i] - left - w / 2) * k, 170 + (y[i] - top - h / 2) * k]);
}
export function Trace({ points }: { points: Fix[] }) {
  if (!points.length) return <p className="panel">Waiting for GPS fixes…</p>;
  const shape = project(points);
  return (
    <svg viewBox="0 0 390 340" aria-label="Recorded GPS trace" className="map">
      <path
        d={shape.map(([x, y], i) => (points[i].gap || !i ? 'M' : 'L') + x + ' ' + y).join(' ')}
        fill="none"
        stroke="#5b9bff"
        strokeWidth={3}
      />
      <circle cx={shape.at(-1)![0]} cy={shape.at(-1)![1]} r={5} fill="white" />
    </svg>
  );
}
export function parseGpx(xml: string, name: string): Route {
  if (/<!DOCTYPE/i.test(xml)) throw Error();
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (
    doc.querySelector('parsererror') ||
    doc.documentElement.localName !== 'gpx' ||
    doc.querySelectorAll('trkseg, rte').length !== 1
  )
    throw Error();
  const nodes = Array.from(doc.querySelectorAll('trkpt, rtept'));
  if (nodes.length < 2 || nodes.length > 20000) throw Error();
  const fixes = nodes.map((n) => ({
    lat: Number(n.getAttribute('lat') || NaN),
    lon: Number(n.getAttribute('lon') || NaN),
    gap: false,
  }));
  if (fixes.some((p) => !(Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180))) throw Error();
  const heights = nodes.map((n) => Number(n.querySelector('ele')?.textContent?.trim() || NaN));
  const elev = heights.every(Number.isFinite) ? heights : [];
  const rad = Math.PI / 180;
  const distKm = fixes.slice(1).reduce((d, p, i) => {
    const q = fixes[i],
      h =
        Math.sin(((p.lat - q.lat) * rad) / 2) ** 2 +
        Math.cos(p.lat * rad) * Math.cos(q.lat * rad) * Math.sin(((p.lon - q.lon) * rad) / 2) ** 2;
    return d + 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
  }, 0);
  if (!(distKm > 0)) throw Error();
  return {
    source: 'gpx',
    name,
    distKm,
    pts: project(fixes),
    geo: fixes,
    elev,
    gainM: elev.length
      ? Math.round(elev.slice(1).reduce((n, e, i) => n + Math.max(0, e - elev[i]), 0))
      : null,
  };
}
export function MapView({
  route: r,
  at = 0,
  draw,
}: {
  route: Route;
  at?: number;
  draw?: (p: number[]) => void;
}) {
  const selected = r.pts[at];
  return (
    <svg
      viewBox="0 0 390 340"
      className="map"
      aria-label="Route outline"
      onClick={(e) => {
        if (!draw) return;
        const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
          e.currentTarget.getScreenCTM()!.inverse(),
        );
        draw([Math.round(p.x), Math.round(p.y)]);
      }}
    >
      {r.source !== 'gpx' && park}
      {r.source === 'sample' ? (
        r.pts
          .slice(1)
          .map(([x, y], i) => (
            <line
              key={i}
              x1={r.pts[i][0]}
              y1={r.pts[i][1]}
              x2={x}
              y2={y}
              strokeWidth="4"
              stroke={
                r.elev[i + 1] - r.elev[i] > 20
                  ? '#e83b2e'
                  : r.elev[i + 1] > r.elev[i]
                    ? '#f28b82'
                    : '#5b9bff'
              }
            />
          ))
      ) : (
        <polyline points={r.pts.join(' ')} stroke="#5b9bff" fill="none" strokeWidth="3" />
      )}
      {r.source === 'sketch' &&
        r.pts.map(([x, y], i) => <rect key={i} x={x - 3} y={y - 3} width={6} height={6} fill="white" />)}
      {selected && (
        <rect
          x={selected[0] - 5}
          y={selected[1] - 5}
          width={10}
          height={10}
          fill="#fff"
          stroke="#e83b2e"
          strokeWidth={2}
        />
      )}
    </svg>
  );
}
export function Routes({
  saved,
  save,
  mi,
}: {
  saved: Route | null;
  save: (r: Route | null) => void;
  mi: boolean;
}) {
  const [r, set] = useState(saved || sample),
    [at, scrub] = useState(0),
    [err, error] = useState('');
  const update = (v: Route) => {
    scrub(0);
    set(v);
    error('');
  };
  const sketch = (pts: number[][]) =>
    update({ name: 'Route sketch', source: 'sketch', pts, elev: [], distKm: 0, gainM: null });
  const lo = Math.min(...r.elev),
    span = Math.max(1, Math.max(...r.elev) - lo);
  return (
    <>
      <div className="panel line">
        <Switch
          items={['Loop', 'Draw']}
          value={r.source === 'gpx' ? '' : r.source === 'sample' ? 'Loop' : 'Draw'}
          change={(v) => (v === 'Loop' ? update(sample) : sketch([]))}
        />
        <label className="btn-flat">
          Import GPX
          <input
            className="file"
            type="file"
            accept=".gpx"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              e.target.value = '';
              try {
                if (f.size > 5000000) throw Error();
                update(parseGpx(await f.text(), f.name));
              } catch {
                error('Use a single GPX track segment or route up to 5 MB and 20,000 points.');
              }
            }}
          />
        </label>
      </div>
      <MapView
        route={r}
        at={at}
        draw={r.source === 'sketch' ? (p) => sketch([...r.pts, p]) : undefined}
      />
      <div className="panel stack">
        {r.source === 'sample' && (
          <div className="line">
            {([5, 8, 12, 18] as const).map((d) => (
              <button
                key={d}
                className="btn-flat"
                aria-pressed={ROUTE_LOOPS[d].some((v) => v.name === r.name)}
                onClick={() => {
                  const variants = ROUTE_LOOPS[d];
                  update({
                    ...variants[(variants.findIndex((v) => v.name === r.name) + 1) % variants.length],
                    source: 'sample',
                  });
                }}
              >
                {distance(d * 1000, mi)}
              </button>
            ))}
          </div>
        )}
        <div className="line">
          <b>{r.name}</b>
          <small>{r.source === 'gpx' ? 'GPX · local' : 'Illustration only'}</small>
        </div>
        {r.source === 'sketch' ? (
          <div className="line">
            <p>Tap to add waypoints · {r.pts.length}</p>
            <button className="btn-flat" onClick={() => sketch(r.pts.slice(0, -1))}>
              Undo
            </button>
          </div>
        ) : (
          <>
            {r.elev.length > 0 && (
              <div className="profile">
                <svg viewBox="0 0 320 58" preserveAspectRatio="none">
                  <polygon
                    fill="#16377a"
                    points={
                      '0,58 ' +
                      r.elev
                        .map((h, i) => [(320 * i) / (r.elev.length - 1), 54 - ((h - lo) / span) * 48])
                        .join(' ') +
                      ' 320,58'
                    }
                  />
                </svg>
                <input
                  type="range"
                  min="0"
                  aria-label="Elevation cursor"
                  max={r.elev.length - 1}
                  value={at}
                  onChange={(e) => scrub(+e.target.value)}
                />
              </div>
            )}
            <Stats
              pairs={[
                [mi ? 'Miles' : 'Km', distance(r.distKm * 1000, mi).split(' ')[0]],
                ['Gain', r.gainM === null ? '—' : r.gainM + ' m'],
                ['Elev.', r.elev.length ? Math.round(r.elev[at]) + ' m' : '—'],
                ['Points', r.pts.length],
              ]}
            />
          </>
        )}
        <p>
          {r.source === 'gpx'
            ? 'Local outline only. Elevation uses the GPX file.'
            : 'Sample map only. Import a GPX for a measured outline. Tap a distance again to cycle loops.'}
        </p>
        {err && <p role="alert">{err}</p>}
        <CTA text="Save & attach route" disabled={r.pts.length < 2} onClick={() => save(r)} />
        {saved && (
          <button className="link" onClick={() => save(null)}>
            Remove saved route
          </button>
        )}
      </div>
    </>
  );
}
