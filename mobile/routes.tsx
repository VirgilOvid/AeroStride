import { useState } from 'react';
import { registerPlugin } from '@capacitor/core';
import { api, type Status } from './connections';
import { profile } from '../core/telemetry';
import { CourseCanvas } from './course-canvas';
import { distance } from './model';
import { CTA, Stats } from './widgets';
export type Route = {
  name: string;
  distKm: number;
  geo: Fix[];
  pins?: Fix[];
  elev: number[];
  gainM: number | null;
  source: 'manual' | 'routed' | 'loop' | 'gpx';
};
export type Fix = { lat: number; lon: number; gap: boolean };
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
    geo: fixes,
    elev,
    gainM: elev.length
      ? Math.round(elev.slice(1).reduce((n, e, i) => n + Math.max(0, e - elev[i]), 0))
      : null,
  };
}
const maps = registerPlugin<{
  show: (data: { edit: boolean; coords: number[][] }) => Promise<{ points?: Fix[] }>;
}>('StrideMap');
const pair = (p: Fix) => [p.lon, p.lat];
function manual(pins: Fix[], name = 'My route'): Route {
  const metres = profile({ geo: pins, elev: [] })?.total ?? 0;
  return { name, geo: pins, pins, elev: [], gainM: null, distKm: metres / 1000, source: 'manual' };
}
function fromServer(data: Status['route'], pins: Fix[], loop: boolean): Route {
  if (
    !data ||
    data.provider !== 'openrouteservice' ||
    !Array.isArray(data.points) ||
    data.points.length < 2 ||
    data.points.length > 20000 ||
    !Number.isFinite(data.metres) ||
    data.metres <= 0 ||
    data.points.some(
      (p) =>
        !Array.isArray(p) ||
        p.length < 2 ||
        p.length > 3 ||
        !p.every(Number.isFinite) ||
        Math.abs(p[0]) > 180 ||
        Math.abs(p[1]) > 90,
    )
  )
    throw Error('Invalid course. Keep your points and retry.');
  const geo = data.points.map(([lon, lat]) => ({ lon, lat, gap: false }));
  if (!profile({ geo, elev: [] })) throw Error('No usable route.');
  return {
    name: loop ? 'My loop' : 'My route',
    source: loop ? 'loop' : 'routed',
    pins: loop ? [pins[0]] : pins,
    geo,
    elev: data.points.every((p) => p.length === 3) ? data.points.map((p) => p[2]) : [],
    distKm: data.metres / 1000,
    gainM: data.ascentM !== null && Number.isFinite(data.ascentM) ? Math.round(data.ascentM) : null,
  };
}
export function Routes({
  saved,
  save,
  mi,
  services,
}: {
  saved: Route | null;
  save: (r: Route | null) => void;
  mi: boolean;
  services: Status;
}) {
  const [r, set] = useState(saved),
    [at, scrub] = useState(0),
    [err, error] = useState(''),
    [busy, wait] = useState(''),
    [lat, latitude] = useState(''),
    [lon, longitude] = useState(''),
    [streets, show] = useState(false),
    [consent, permit] = useState(false),
    [target, length] = useState(mi ? '3' : '5'),
    [variant, next] = useState(0);
  const pins = r?.pins ?? [],
    edit = r?.source === 'manual',
    routed = r?.source === 'routed' || r?.source === 'loop';
  const valid = !!r && r.distKm > 0 && r.geo.length >= 2;
  const lo = r?.elev.length ? Math.min(...r.elev) : 0,
    span = Math.max(1, Math.max(...(r?.elev ?? [])) - lo);
  function update(course: Route | null) {
    set(course);
    scrub(0);
    error('');
  }
  function change(points: Fix[]) {
    if (points.length > 30) {
      error('Use up to 30 pins.');
      return;
    }
    update(manual(points, r?.name));
  }
  function start(a: number, b: number) {
    if (!(Math.abs(a) <= 85 && Math.abs(b) <= 180)) {
      error('Check the latitude (±85) and longitude (±180).');
      return;
    }
    update(manual([{ lat: a, lon: b, gap: false }]));
    next(0);
  }
  async function run(task: string, fn: () => Promise<void>) {
    if (busy) return;
    wait(task);
    error('');
    try {
      await fn();
    } catch (e) {
      error(e instanceof Error ? e.message : 'Could not complete this request.');
    } finally {
      wait('');
    }
  }
  function locate() {
    run('Finding your position…', async () => {
      try {
        const f = await new Promise<GeolocationPosition>((ok, no) =>
          navigator.geolocation.getCurrentPosition(ok, no, {
            enableHighAccuracy: true,
            timeout: 15000,
            maximumAge: 10000,
          }),
        );
        start(f.coords.latitude, f.coords.longitude);
        if (f.coords.accuracy > 80) error('Approximate location. Check the start before saving.');
      } catch {
        throw Error('No location fix. Allow location access or enter coordinates.');
      }
    });
  }
  function online(loop: boolean) {
    if (!services.routing || !services.email || !consent || !pins.length) return;
    run(loop ? 'Looking for a loop…' : 'Finding paths…', async () => {
      const metres = Math.round(Number(target) * (mi ? 1609.344 : 1000));
      if (loop && (!Number.isInteger(metres) || metres < 500 || metres > 100000))
        throw Error(
          'Choose a distance from ' + distance(500, mi) + ' to ' + distance(100000, mi) + '.',
        );
      const spec = loop ? { origin: pair(pins[0]), metres, variant } : { points: pins.map(pair) };
      if (loop) next((variant + 1) % 10000);
      const answer = await api.action({ action: 'route', spec: JSON.stringify(spec) });
      const course = fromServer(answer.route, pins, loop);
      if (r?.name && r.name !== 'My route') course.name = r.name;
      update(course);
    });
  }
  function google() {
    if (!r || !services.maps) return;
    run('Opening Google Maps…', async () => {
      const result = await maps.show({ edit, coords: r.geo.map(pair) });
      if (edit && result.points?.length) change(result.points);
    });
  }
  return (
    <section className="courses">
      <div className="panel stack">
        <div className="line">
          <h2>{r ? 'Course details' : 'Choose a start'}</h2>
          {r && (
            <button
              className="link"
              disabled={!!busy}
              onClick={() => {
                update(null);
                show(false);
                permit(false);
              }}
            >
              New route
            </button>
          )}
        </div>
        {!r && (
          <>
            <div className="where" aria-hidden="true">
              <svg viewBox="0 0 340 146" fill="none">
                <defs>
                  <pattern
                    id="grid"
                    width="22"
                    height="22"
                    patternUnits="userSpaceOnUse"
                    x="170"
                    y="73"
                  >
                    <path d="M0 22V0H22" stroke="#234677" />
                  </pattern>
                  <radialGradient id="glow">
                    <stop stopColor="#1651a2" stopOpacity=".64" />
                    <stop offset="1" stopColor="#0a172b" stopOpacity="0" />
                  </radialGradient>
                </defs>
                <rect width="340" height="146" fill="url(#grid)" />
                <ellipse cx="170" cy="73" rx="145" ry="91" fill="url(#glow)" />
                <circle cx="170" cy="73" r="57" stroke="#2759a8" strokeDasharray="3 5" />
                <circle cx="170" cy="73" r="35" stroke="#4f8afa" fill="#2067fa33" />
                <path d="M103 73h22m90 0h22M170 6v22m0 90v22" stroke="#7aa5f9" />
                <path
                  d="M170 51l15 37-15-8-15 8z"
                  fill="#fff"
                  stroke="#ddeeff"
                  strokeLinejoin="round"
                  strokeWidth="2"
                />
              </svg>
            </div>
            <p>
              Drop a pin at your location, enter coordinates or open a GPX file. You can plan on the
              grid without sharing your location.
            </p>
            <label className="permission">
              <input type="checkbox" checked={streets} onChange={(e) => show(e.target.checked)} />
              Show streets · Share the map area with OpenStreetMap
            </label>
            <CTA text="Use my location" disabled={!!busy} onClick={locate} />
            <details>
              <summary>Enter coordinates</summary>
              <form
                className="coords"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (lat.trim() && lon.trim()) start(Number(lat), Number(lon));
                }}
              >
                <label>
                  Latitude
                  <input
                    required
                    value={lat}
                    placeholder="38.00"
                    onChange={(e) => latitude(e.target.value)}
                  />
                </label>
                <label>
                  Longitude
                  <input
                    required
                    value={lon}
                    placeholder="−78.00"
                    onChange={(e) => longitude(e.target.value.replace('−', '-'))}
                  />
                </label>
                <button className="btn-flat" disabled={!!busy}>
                  Set start
                </button>
              </form>
            </details>
            {saved && (
              <button className="link" disabled={!!busy} onClick={() => update(saved)}>
                Back to {saved.name}
              </button>
            )}
          </>
        )}
        {r && (
          <div className="line">
            <b className="route-title">{r.name}</b>
            <small className="label-row">
              {{ gpx: 'GPX', manual: 'STRAIGHT LINES', routed: 'PATHS', loop: 'LOOP' }[r.source]}
            </small>
          </div>
        )}
        {!r && (
          <label className="btn-flat">
            Import GPX <span>↑</span>
            <input
              className="file"
              type="file"
              disabled={!!busy}
              accept=".gpx"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                run('Reading GPX…', async () => {
                  try {
                    if (file.size > 5000000) throw Error();
                    update(parseGpx(await file.text(), file.name));
                  } catch {
                    throw Error(
                      'Use a single GPX track segment or route up to 5 MB and 20,000 points.',
                    );
                  }
                });
              }}
            />
          </label>
        )}
      </div>
      {r && (
        <>
          <CourseCanvas
            key={[r.source, r.geo[0].lon, r.geo[0].lat].join('/')}
            points={r.geo}
            pins={edit ? pins : [r.geo[0], r.geo.at(-1)!]}
            cursor={r.elev.length ? r.geo[at] : undefined}
            streets={streets}
            draw={edit && !busy ? (f) => change([...pins, f]) : undefined}
          />
          <div className="panel stack">
            {edit && (
              <div className="line">
                <small>Drag to pan · Tap to add pins</small>
                <button
                  className="btn-flat"
                  disabled={!!busy || pins.length < 2}
                  onClick={() => change(pins.slice(0, -1))}
                >
                  Undo
                </button>
              </div>
            )}
            <label className="permission">
              <input type="checkbox" checked={streets} onChange={(e) => show(e.target.checked)} />
              Show streets · Share this area with OpenStreetMap
            </label>
            {services.maps && (
              <>
                <button className="btn-flat" disabled={!!busy} onClick={google}>
                  {edit ? 'Edit pins' : 'View course'} in Google Maps
                </button>
                <small>Opening Google Maps shares the displayed area with Google.</small>
              </>
            )}
            {r.elev.length > 0 && (
              <div className="profile">
                <svg viewBox="0 0 320 58" preserveAspectRatio="none">
                  <polygon
                    fill="#16377a"
                    points={
                      '0,58 ' +
                      r.elev
                        .map((h, i) => [
                          (320 * i) / (r.elev.length - 1),
                          54 - ((h - lo) / span) * 48,
                        ])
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
                [edit ? 'Pins' : 'Points', r.geo.length],
              ]}
            />
            {edit && (
              <p>
                Distance follows straight lines between pins. Check road crossings and access before
                you run.
              </p>
            )}
            {routed && (
              <>
                <a
                  className="route-credit"
                  href="https://creativecommons.org/licenses/by-sa/4.0/"
                  target="_blank"
                  rel="noreferrer"
                >
                  © openrouteservice.org by HeiGIT · © OpenStreetMap contributors · CC BY-SA 4.0
                </a>
                <button className="btn-flat" disabled={!!busy} onClick={() => change(pins)}>
                  Return to pins
                </button>
              </>
            )}
            {(edit || r.source === 'loop') &&
              (services.routing ? (
                services.email ? (
                  <>
                    <label className="permission">
                      <input
                        type="checkbox"
                        disabled={!!busy}
                        checked={consent}
                        onChange={(e) => permit(e.target.checked)}
                      />
                      Allow AeroStride to verify my Aero sign-in and send the selected pins to
                      HeiGIT for online routes.
                    </label>
                    {pins.length > 1 ? (
                      <button
                        className="btn-flat"
                        disabled={!consent || !!busy}
                        onClick={() => online(false)}
                      >
                        Follow paths
                      </button>
                    ) : (
                      <div className="line">
                        <label>
                          Loop ({mi ? 'mi' : 'km'}){' '}
                          <input
                            aria-label="Loop distance"
                            type="number"
                            step="0.1"
                            value={target}
                            onChange={(e) => length(e.target.value)}
                            disabled={!!busy}
                          />
                        </label>
                        <button
                          className="btn-flat"
                          disabled={!consent || !!busy}
                          onClick={() => online(true)}
                        >
                          {edit ? 'Find loop' : 'Another loop'}
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <p>Sign in to Aero to find loops or follow paths.</p>
                )
              ) : (
                <p>Online loops and path routing are unavailable in this build.</p>
              ))}
          </div>
        </>
      )}
      <div className={busy || err || valid || saved ? 'panel stack' : undefined}>
        {busy && (
          <p role="status" className="status">
            {busy}
          </p>
        )}
        {err && <p role="alert">{err}</p>}
        {valid && (
          <>
            <label>
              Route name
              <input
                className="course-name"
                disabled={!!busy}
                maxLength={72}
                value={r.name}
                onChange={(e) => set({ ...r, name: e.target.value })}
              />
            </label>
            <CTA
              text="Save & attach route"
              disabled={!!busy || !r.name.trim()}
              onClick={() => save({ ...r, name: r.name.trim() })}
            />
          </>
        )}
        {saved && (
          <button className="link" disabled={!!busy} onClick={() => save(null)}>
            Remove saved route
          </button>
        )}
      </div>
    </section>
  );
}
