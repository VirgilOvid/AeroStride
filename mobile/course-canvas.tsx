import { useRef, useState } from 'react';
import { world, clamp } from '../core/telemetry';
import type { Fix } from './routes';
import './courses.css';

const width = 360,
  height = 264;
export function CourseCanvas({
  points,
  pins,
  cursor,
  streets,
  draw,
}: {
  points: Fix[];
  pins: Fix[];
  cursor?: Fix;
  streets: boolean;
  draw?: (f: Fix) => void;
}) {
  const [offset, move] = useState([0, 0]),
    [zoom, setZoom] = useState(0),
    [failed, fail] = useState(false);
  const drag = useRef<{ id: number; start: number[]; offset: number[]; moved: boolean } | null>(
    null,
  );
  const xy = points.map(world);
  const [ox, oy] = xy[0];
  const xs = xy.map((p) => p[0]),
    ys = xy.map((p) => p[1]);
  const l = Math.min(...xs),
    r = Math.max(...xs),
    t = Math.min(...ys),
    b = Math.max(...ys);
  const fit = Math.floor(
    Math.log2(Math.min((width - 70) / (r - l || 1e-8), (height - 76) / (b - t || 1e-8)) / 256),
  );
  const z = clamp((draw ? 15 : Math.min(16, fit)) + zoom, 2, 18);
  const scale = 256 * 2 ** z;
  const cx = (draw ? ox : (l + r) / 2) + offset[0],
    cy = (draw ? oy : (b + t) / 2) + offset[1];
  const left = cx * scale - width / 2,
    top = cy * scale - height / 2;
  const screen = ([u, v]: number[]) => [u * scale - left, v * scale - top];
  const tiles = [];
  if (streets)
    for (let i = Math.floor(left / 256); i * 256 < left + width; i++)
      for (let j = Math.floor(top / 256); j * 256 < top + height; j++) {
        if (j < 0 || j >= 2 ** z || i < 0 || i >= 2 ** z) continue;
        const id = [z, i, j].join('/');
        tiles.push(
          <image
            key={id}
            href={'https://tile.openstreetmap.org/' + id + '.png'}
            x={256 * i - left}
            y={256 * j - top}
            width={256}
            height={256}
            onError={() => fail(true)}
          />,
        );
      }
  const selected = cursor && screen(world(cursor));
  const metres = (40075017 * Math.cos(Math.atan(Math.sinh(Math.PI * (1 - 2 * cy))))) / scale;
  const tick = 10 ** Math.floor(Math.log10(metres * 94));
  const bar = [5, 2, 1].find((n) => n * tick <= metres * 94)! * tick;
  function pos(e: React.PointerEvent<SVGSVGElement>) {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      e.currentTarget.getScreenCTM()!.inverse(),
    );
    return [p.x, p.y];
  }
  return (
    <div className="course-canvas">
      <svg
        className="map"
        viewBox="0 0 360 264"
        aria-label="Course map"
        style={{ touchAction: 'none' }}
        onPointerDown={(e) => {
          if (!e.isPrimary) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { id: e.pointerId, start: pos(e), offset, moved: false };
        }}
        onPointerCancel={() => (drag.current = null)}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          const [x, y] = pos(e),
            dx = d.start[0] - x,
            dy = d.start[1] - y;
          if (Math.hypot(dx, dy) > 4) d.moved = true;
          if (d.moved)
            move([
              clamp(
                d.offset[0] + dx / scale,
                -(draw ? ox : (l + r) / 2),
                1 - (draw ? ox : (l + r) / 2),
              ),
              clamp(
                d.offset[1] + dy / scale,
                -(draw ? oy : (b + t) / 2),
                1 - (draw ? oy : (b + t) / 2),
              ),
            ]);
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          drag.current = null;
          if (!draw || d.moved) return;
          const [x, y] = pos(e),
            lon = ((x + left) / scale) * 360 - 180,
            lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + top)) / scale))) * 180) / Math.PI;
          if (Math.abs(lon) <= 180 && Math.abs(lat) <= 85) draw({ lat, lon, gap: false });
        }}
      >
        <defs>
          <pattern
            id="local-grid"
            x={-left % 32}
            y={-top % 32}
            width="32"
            height="32"
            patternUnits="userSpaceOnUse"
          >
            <path d="M0 32V0H32" stroke="#263246" fill="none" />
          </pattern>
        </defs>
        <rect width="360" height="264" fill="url(#local-grid)" />
        <g opacity={0.79}>{tiles}</g>
        <polyline points={xy.map(screen).join(' ')} stroke="#071b3c" strokeWidth={7} fill="none" />
        <polyline
          points={xy.map(screen).join(' ')}
          stroke={draw ? '#659fff' : '#ff632f'}
          strokeWidth={3.6}
          strokeLinejoin="round"
          fill="none"
        />
        {pins.map((f, i) => {
          const [x, y] = screen(world(f));
          return (
            <circle
              key={i}
              cx={x}
              cy={y}
              r={i === 0 ? 6 : 4}
              fill={i === 0 ? '#46d287' : '#2468ed'}
              stroke="white"
              strokeWidth={2}
            />
          );
        })}
        {selected && (
          <circle
            cx={selected[0]}
            cy={selected[1]}
            r={5}
            fill="white"
            stroke="#002968"
            strokeWidth={2}
          />
        )}
        <g fill="white" fontFamily="monospace" fontSize={10}>
          <rect x="10" y="10" width={draw ? 149 : 100} height="24" rx="3" fill="#10141dee" />
          <text x="18" y="26">
            {draw ? 'TAP TO ADD  ·  ' + pins.length + '/30' : 'COURSE VIEW'}
          </text>
          <rect x="10" y="222" width={bar / metres + 20} height={32} rx="3" fill="#10141dee" />
          <text x={20} y={237}>
            {bar >= 1000 ? bar / 1000 + ' km' : bar + ' m'}
          </text>
          <path
            d={'M20 241v4h' + bar / metres + 'v-4'}
            fill="none"
            stroke="white"
            strokeWidth={2}
          />
        </g>
      </svg>
      <div className="course-controls">
        <button disabled={z === 18} aria-label="Zoom in" onClick={() => setZoom(zoom + 1)}>
          +
        </button>
        <button disabled={z === 2} aria-label="Zoom out" onClick={() => setZoom(zoom - 1)}>
          −
        </button>
        <button
          aria-label="Recenter"
          onClick={() => {
            move([0, 0]);
            setZoom(0);
          }}
        >
          ◎
        </button>
      </div>
      {streets && (
        <a
          className="geo-credit"
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
        >
          {failed ? 'Tiles unavailable · ' : ''}© OpenStreetMap contributors
        </a>
      )}
    </div>
  );
}
