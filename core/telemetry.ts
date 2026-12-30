export type Lap = {
  index: number;
  activeMs: number;
  mm: number;
  manual: boolean;
  uncertain: boolean;
  bpm: number | null;
};
export type LatLon = { lat: number; lon: number };
type Course = { geo?: LatLon[]; elev: number[] };
export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export function paceSeconds(text: string) {
  const parsed = /^(\d{1,2}):([0-5]\d)$/.exec(text.trim());
  if (!parsed) return null;
  const seconds = Number(parsed[1]) * 60 + Number(parsed[2]);
  return seconds >= 60 ? seconds : null;
}
export function splitTime(end: Lap, prior?: Lap) {
  const seconds = (end.activeMs - (prior?.activeMs ?? 0)) / 1000;
  const metres = (end.mm - (prior?.mm ?? 0)) / 1000;
  return {
    seconds,
    metres,
    pace: end.uncertain || metres < 10 || seconds <= 0 ? null : seconds / metres,
  };
}
// Cost ratio from Minetti et al. (2002), equation 13. A route estimate only.
export function adjustedPace(raw: number | null, grade: number | null) {
  if (!raw || grade == null || !Number.isFinite(grade) || Math.abs(grade) > 0.2) return null;
  const g = grade;
  return (raw * 3.6) / (3.6 + g * (19.5 + g * (46.3 + g * (-43.3 + g * (-30.4 + g * 155.4)))));
}
const rad = Math.PI / 180;
const earth = 6371000;
export function world(p: LatLon) {
  return [
    (p.lon + 180) / 360,
    (1 - Math.asinh(Math.tan(clamp(p.lat, -85.0511, 85.0511) * rad)) / Math.PI) / 2,
  ];
}
export function profile(course?: Course | null) {
  const points = course?.geo;
  if (!points || points.length < 2) return null;
  const elev = course!.elev;
  const elevation = elev.length === points.length && elev.every(Number.isFinite);
  const at = [0],
    spans: number[] = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    const m =
      earth * rad * Math.hypot((a.lon - b.lon) * Math.cos((rad * (a.lat + b.lat)) / 2), a.lat - b.lat);
    at.push(at[i - 1] + m);
    spans.push(m);
  }
  const total = at[at.length - 1];
  if (total < 1 || !Number.isFinite(total)) return null;
  function height(d: number) {
    let l = 0,
      h = at.length - 1;
    while (h - l > 1) {
      const i = Math.floor((l + h) / 2);
      if (at[i] < d) l = i;
      else h = i;
    }
    return elev[l] + (elev[h] - elev[l]) * clamp((d - at[l]) / (at[h] - at[l] || 1));
  }
  function grade(d: number) {
    const a = Math.max(0, d - 50),
      b = Math.min(total, d + 50);
    return elevation && b - a >= 60 ? (height(b) - height(a)) / (b - a) : null;
  }
  function match(p: LatLon, travelled: number) {
    const k = rad * earth,
      c = Math.cos(p.lat * rad);
    let best = Infinity,
      along = 0,
      distance = Infinity;
    for (let i = 0; i < spans.length; i++) {
      const a = points![i],
        b = points![i + 1];
      const x = (a.lon - p.lon) * k * c,
        y = (a.lat - p.lat) * k,
        dx = (b.lon - a.lon) * k * c,
        dy = (b.lat - a.lat) * k;
      const frac = clamp(-(x * dx + y * dy) / (dx * dx + dy * dy || 1));
      const off = Math.hypot(x + dx * frac, y + dy * frac);
      const d = at[i] + frac * spans[i];
      const score = off + Math.min(12, Math.abs(travelled - d) * 0.04);
      if (score < best) {
        best = score;
        along = d;
        distance = off;
      }
    }
    if (distance > 35) return null;
    let climb = null;
    if (elevation) {
      for (let offset = 50; offset <= 500 && offset + along + 50 <= total; offset += 25) {
        const value = grade(along + offset);
        if (value !== null && value >= 0.03) {
          climb = { offset: offset - 50, grade: value };
          break;
        }
      }
    }
    return { along, remaining: Math.max(0, total - along), grade: grade(along), climb };
  }
  const heights = elevation ? Array.from({ length: 121 }, (_, i) => height((i * total) / 120)) : [];
  return { total, match, heights };
}
