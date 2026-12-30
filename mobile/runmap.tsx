import { useMemo, useRef, useState, useEffect } from 'react';
import { world, clamp } from '../core/telemetry';
import type { Route, Fix } from './routes';
import { distance } from './model';
import type { profile } from '../core/telemetry';
type Profile = NonNullable<ReturnType<typeof profile>>;
type Match = ReturnType<Profile['match']>;
export const pct = (v: number) => (v > 0 ? '+' : '') + (v * 100).toFixed(1) + '%';
function drawing(route: Route | null, fixes: Fix[], size: number[], follow: boolean, zoom: number) {
  const plan = (route?.geo ?? []).map(world),
    track = fixes.map(world);
  const pts = [...plan, ...track],
    [w, h] = size;
  const head = track.at(-1);
  if (!pts.length) return null;
  let l = 1,
    t = 1,
    r = 0,
    b = 0;
  for (const [x, y] of pts) {
    l = Math.min(l, x);
    t = Math.min(t, y);
    r = Math.max(r, x);
    b = Math.max(b, y);
  }
  const fit = Math.floor(
    Math.log2(
      Math.min(Math.max(10, w - 44) / (r - l || 1e-9), Math.max(10, h - 62) / (b - t || 1e-9)) /
        256,
    ),
  );
  const z = clamp((follow && head ? 16 : Math.min(fit, 16)) + zoom, 1, 18);
  const scale = 256 * 2 ** z,
    [cx, cy] = follow && head ? head : [(l + r) / 2, (t + b) / 2];
  const left = cx * scale - w / 2,
    top = cy * scale - h / 2 - 6;
  const screen = ([x, y]: number[]) => [
    +(x * scale - left).toFixed(1),
    +(y * scale - top).toFixed(1),
  ];
  const line = (points: number[][], live = false) =>
    points.map((p, i) => (!i || (live && fixes[i].gap) ? 'M' : 'L') + screen(p).join(' ')).join('');
  const tiles = [];
  for (let x = Math.floor(left / 256); x * 256 < left + w; x++)
    for (let y = Math.floor(top / 256); y * 256 < top + h; y++) {
      if (y >= 0 && y < 2 ** z)
        tiles.push({
          key: [z, ((x % 2 ** z) + 2 ** z) % 2 ** z, y].join('/'),
          x: x * 256 - left,
          y: y * 256 - top,
        });
    }
  const arrow = head ? screen(head) : null;
  let angle = null;
  if (arrow)
    for (let i = track.length - 2; i >= 0 && i >= track.length - 12; i--) {
      if (fixes[i + 1].gap) break;
      const p = screen(track[i]),
        dx = arrow[0] - p[0],
        dy = arrow[1] - p[1];
      if (Math.hypot(dx, dy) > 3) {
        angle = (Math.atan2(dx, -dy) * 180) / Math.PI;
        break;
      }
    }
  return { plan: line(plan), track: line(track, true), arrow, angle, tiles };
}
export function RunMap({
  route,
  fixes,
  profile,
  matched,
  mi,
  live,
  streets,
  fresh,
  light,
}: {
  route: Route | null;
  fixes: Fix[];
  profile: Profile | null;
  matched: Match;
  mi: boolean;
  live: boolean;
  streets: boolean;
  fresh: boolean;
  light: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, resize] = useState([390, 190]),
    [follow, center] = useState(false),
    [zoom, scale] = useState(0);
  const [failed, fail] = useState(false);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      resize([entry.contentRect.width, entry.contentRect.height]),
    );
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  const model = useMemo(
    () => drawing(route, fixes, size, follow, zoom),
    [route, fixes, size, follow, zoom],
  );
  const caption = route?.geo ? route.name : live ? 'Recorded route' : (route?.name ?? 'Preview');
  const remain = matched
    ? ' · ' + distance(matched.remaining, mi) + ' left'
    : route?.geo && fresh
      ? ' · Off course'
      : '';
  const heights = profile?.heights ?? [],
    min = Math.min(...heights),
    range = Math.max(1, Math.max(...heights) - min);
  const climb = matched?.climb;
  const x = profile && matched ? (matched.along / profile.total) * 120 : null;
  return (
    <div className="run-geo">
      <div ref={ref} className="run-canvas">
        {model ? (
          <>
            {streets && (
              <div className={'run-tiles ' + (light ? '' : 'dim')}>
                {model.tiles.map((t) => (
                  <img
                    key={t.key}
                    alt=""
                    src={'https://tile.openstreetmap.org/' + t.key + '.png'}
                    width={256}
                    height={256}
                    onError={() => fail(true)}
                    style={{ left: t.x, top: t.y }}
                  />
                ))}
              </div>
            )}
            <svg
              viewBox={'0 0 ' + size.join(' ')}
              aria-label="Course and recorded GPS trace"
              className="run-lines"
            >
              {[model.plan, model.track].map((d, i) => (
                <g key={i} strokeLinejoin="round" strokeLinecap="round" fill="none">
                  <path d={d} stroke="#061422" strokeWidth="6" />
                  <path d={d} stroke={i ? '#438aff' : '#ff582c'} strokeWidth="3.6" />
                </g>
              ))}
              {model.arrow && (
                <g transform={'translate(' + model.arrow.join(' ') + ')'}>
                  <circle r="12" fill="#2166f577" />
                  <circle
                    r="5.5"
                    fill={fresh ? '#fff' : '#a1a1aa'}
                    stroke="#2166f5"
                    strokeWidth="2"
                  />
                  {fresh && model.angle !== null && (
                    <path
                      transform={'rotate(' + model.angle + ')'}
                      d="M0 -19 L-5 -9 L0 -11 L5 -9 Z"
                      fill="white"
                      stroke="#172143"
                    />
                  )}
                </g>
              )}
            </svg>
            {streets && (
              <a
                href="https://www.openstreetmap.org/copyright"
                className="geo-credit"
                target="_blank"
                rel="noreferrer"
              >
                © OpenStreetMap contributors
              </a>
            )}
            <button
              className="geo-follow"
              aria-label={follow ? 'Fit route' : 'Follow position'}
              onClick={() => {
                center(!follow);
                scale(0);
              }}
            >
              {follow ? '⤢' : '◎'}
            </button>
            <div className="geo-zoom">
              <button aria-label="Zoom in" onClick={() => scale(Math.min(zoom + 1, 6))}>
                +
              </button>
              <button aria-label="Zoom out" onClick={() => scale(Math.max(zoom - 1, -6))}>
                −
              </button>
            </div>
          </>
        ) : (
          <div className="geo-empty">Waiting for GPS</div>
        )}
        <span className="geo-label">
          {caption}
          {(route?.source === 'routed' || route?.source === 'loop') && (
            <small style={{ display: 'block' }}>
              © openrouteservice.org by HeiGIT · © OpenStreetMap contributors
            </small>
          )}
          {remain}
        </span>
      </div>
      <div className="geo-strip">
        {heights.length > 0 && (
          <svg viewBox="0 0 120 24" aria-label="Course elevation">
            <polyline
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              points={heights.map((v, i) => i + ',' + (22 - ((v - min) * 20) / range)).join(' ')}
            />
            {x !== null && <line x1={x} y1="0" x2={x} y2="24" stroke="#ff633e" strokeWidth="2" />}
          </svg>
        )}
        <span>
          {failed
            ? 'Tiles unavailable'
            : climb
              ? (climb.offset
                  ? 'Climb in ' +
                    (mi ? Math.round(climb.offset * 3.28084) + ' ft' : climb.offset + ' m')
                  : 'Climbing') +
                ' · ' +
                pct(climb.grade)
              : matched?.grade != null
                ? 'Grade · ' + pct(matched.grade)
                : profile
                  ? 'Course · ' + distance(profile.total, mi)
                  : !live
                    ? 'Route preview'
                    : fresh
                      ? 'GPS trace · North up'
                      : 'Waiting for signal'}
        </span>
      </div>
    </div>
  );
}
