import { calendar, epoch } from './intake.ts';
import { byId, type Card } from './catalog.ts';
import { runningPlan, type Plan, type Agenda } from './running.ts';
import type { Activity } from './progress.ts';

export function editError(
  today: string,
  p: Plan,
  rows: Activity[],
  agenda: Agenda,
  day: string,
  card: Card,
) {
  const { event, start } = calendar(p.event, p.weeks);
  if (!day || day < today || day < start || day >= event) return 'Choose a day inside your plan.';
  const t = epoch(day),
    dow = (t + 3) % 7;
  if (p.paused || !p.cleared || !p.caps[dow] || p.skipped?.includes(day))
    return 'This day is unavailable. Review your plan or restore the day first.';
  if ((!p.mode || p.mode === 'race') && epoch(event) - t <= 1)
    return 'Keep the day before your race free.';
  if (rows.some((a) => a.day === day) || agenda[day]) return 'This day already has a session.';
  const r = runningPlan(today, p, rows, agenda),
    entry = byId.get(card.workout.id);
  if (
    card.workout.status !== 'manual' &&
    (!entry || entry.access !== 'plan' || entry.min > r.runner.level || entry.max < r.runner.level)
  )
    return 'Choose an eligible workout for your current training.';
  const load = r.budget(card),
    long = card.focus === 'Long';
  if (long && !p.long.includes(dow)) return 'Choose a preferred long day.';
  if (
    entry &&
    load.work &&
    (!p.structured || r.provisional || r.runner.level < 2 || !r.runner.longest30M)
  )
    return 'Faster work needs a running history and structured training enabled.';
  if (entry && card.focus === 'Hills' && !p.hills)
    return 'Enable familiar hills in Plan details first.';
  if (entry && !r.provisional && r.runner.longest30M && load.metres > r.runner.longest30M * 1.1)
    return 'Choose a run closer to your recent longest distance.';
  if (
    entry &&
    (r.provisional || !r.runner.longest30M) &&
    !r.days.some(
      (d) =>
        d.primary?.card.workout.id === card.workout.id ||
        d.alternatives.some((a) => a.card.workout.id === card.workout.id),
    )
  )
    return 'Choose a suggested session until more history is available.';
  const booked = [
    ...rows.map((a) => ({
      t: epoch(a.day),
      metres: a.metres,
      hard: a.load !== 'easy',
      uncertain: !!(a.estimatedMm || a.unknownMs),
    })),
    ...Object.entries(agenda)
      .filter(([d]) => d >= today && !rows.some((a) => a.day === d))
      .map(([d, s]) => ({
        t: epoch(d),
        metres: r.budget(s.card).metres,
        hard: true,
        uncertain: false,
      })),
  ];
  const week = booked.filter((b) => b.t >= t - dow && b.t < t - dow + 7);
  if (week.some((b) => b.uncertain)) return 'Review this week’s missing distance first.';
  if (
    load.seconds > p.caps[dow] * 60 ||
    load.metres + week.reduce((n, b) => n + b.metres, 0) > Math.min(r.ceiling, p.limit)
  )
    return 'This exceeds the available time or weekly limit.';
  if (
    booked.some((b) => Math.abs(t - b.t) < 2 && (r.runner.level === 1 || r.provisional || b.hard))
  )
    return 'Leave a recovery day between these runs.';
  if ((long || load.work) && booked.some((b) => b.hard && Math.abs(b.t - t) < 3))
    return 'Allow more time between demanding sessions.';
  for (let i = t - 6; i <= t; i++)
    if (
      booked.filter((b) => b.t >= i && b.t < i + 7).length >=
      Math.min(p.days ?? 4, r.provisional || r.runner.level === 1 ? 3 : 7)
    )
      return 'This exceeds your runs per week.';
  return '';
}
