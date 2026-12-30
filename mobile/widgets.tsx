import type { Step } from '../core/workouts';
import { Card, clock, dose, total, distance } from './model';
import type { ReactNode } from 'react';
export function Row({
  title,
  sub,
  onClick,
  end,
}: {
  title: string;
  sub?: string;
  onClick?: () => void;
  end?: ReactNode;
}) {
  const content = (
    <>
      <div>
        <div className="row-title">{title}</div>
        {sub && <div className="row-sub">{sub}</div>}
      </div>
      {end ?? (onClick && <span className="chevron">›</span>)}
    </>
  );
  return onClick ? (
    <button className="hairline-row clickable" onClick={onClick}>
      {content}
    </button>
  ) : (
    <div className="hairline-row">{content}</div>
  );
}
export function Switch({
  items,
  value,
  change,
}: {
  items: string[];
  value: string;
  change: (v: string) => void;
}) {
  return (
    <div className="seg-group">
      {items.map((i) => (
        <button
          key={i}
          aria-pressed={value === i}
          className={'seg-btn ' + (i === value ? 'active' : '')}
          onClick={() => change(i)}
        >
          {i}
        </button>
      ))}
    </div>
  );
}
export function Stats({ pairs }: { pairs: [string, string | number][] }) {
  return (
    <div className="metrics-4col">
      {pairs.map(([name, val]) => (
        <div key={name}>
          <div className="metric-cell-label">{name}</div>
          <div className="metric-cell-val mono">{val}</div>
        </div>
      ))}
    </div>
  );
}
export function CTA({
  text,
  onClick,
  disabled = false,
}: {
  text: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button className="cta-vermilion" onClick={onClick} disabled={disabled}>
      {text}
      <span>→</span>
    </button>
  );
}
const tones: Record<string, [number, string]> = {
  easy: [0.45, '#5b9bff'],
  open: [0.65, '#5b9bff'],
  controlled: [0.74, '#f28b82'],
  steady: [0.6, '#5b9bff'],
  threshold: [0.84, '#e83b2e'],
  fast: [1, '#e83b2e'],
  relaxed: [0.65, '#f28b82'],
};
export function Chart({
  card,
  index = -1,
  remaining = 0,
}: {
  card: Card;
  index?: number;
  remaining?: number;
}) {
  const { steps, fixedMm } = dose(card);
  // Mixed charts use even step widths. A measured effort has no prescribed duration.
  const amounts = steps.map((s) => s.seconds ?? s.metres!);
  const weights = fixedMm ? steps.map(() => 1) : amounts;
  const sum = weights.reduce((a, b) => a + b, 0);
  let x = 0;
  const marks = steps.map((s, i) => {
    const w = (320 * weights[i]) / sum;
    const [ratio, color] =
      s.phase === 'work' || s.phase === 'drill'
        ? (tones[s.target] ?? tones.open)
        : [s.phase === 'warmup' ? 0.38 : 0.27, '#71717a'];
    const start = x;
    x += w;
    return (
      <rect
        key={i}
        data-phase={s.phase}
        x={start}
        y={58 - ratio * 53}
        width={w - Math.min(1, w / 5)}
        height={ratio * 53}
        fill={color}
        opacity={i < index ? 0.46 : 1}
      />
    );
  });
  const cursor =
    index >= 0 && index < steps.length
      ? ((weights.slice(0, index).reduce((a, b) => a + b, 0) +
          weights[index] * (1 - remaining / amounts[index])) /
          sum) *
        320
      : null;
  return (
    <svg
      className="chart"
      role="img"
      aria-label={card.title + ' · ' + steps.length + ' steps'}
      viewBox="0 0 320 74"
      preserveAspectRatio="none"
    >
      {marks}
      <path d="M0 58H320" stroke="#454550" />
      {cursor !== null && <path d={'M' + cursor + ' 1v59'} stroke="currentColor" strokeWidth={2} />}
      {[0, 0.5, 1].map((r, i) => (
        <text
          key={r}
          fontSize="9"
          fill="#9999a4"
          textAnchor={i === 0 ? 'start' : i === 1 ? 'middle' : 'end'}
          x={r * 320}
          y={71}
        >
          {fixedMm ? (r ? Math.round(r * sum) + ' steps' : 'Start') : clock(sum * r)}
        </text>
      ))}
    </svg>
  );
}
function outline(card: Card, mi: boolean) {
  const describe = (s: Step) => {
    const amount = s.seconds
      ? s.seconds % 60 === 0
        ? s.seconds / 60 + ' min'
        : s.seconds < 60
          ? s.seconds + ' s'
          : clock(s.seconds)
      : s.metres === 1609.344
        ? '1 mi'
        : s.metres! < 1600
          ? s.metres + ' m'
          : distance(s.metres!, mi);
    const effort =
      s.phase === 'warmup'
        ? 'warm-up'
        : s.phase === 'cooldown'
          ? 'cool-down'
          : s.target.replaceAll('-', ' ');
    return amount + ' ' + effort;
  };
  return card.workout.blocks
    .map((b) => {
      if (!('repeat' in b)) return describe(b);
      const rest =
        b.between && b.repeat > 1
          ? ' / ' + describe(b.between) + (b.includeLastRecovery ? ' each' : ' between')
          : '';
      return b.repeat + ' × ' + describe(b.work) + rest;
    })
    .join(' → ');
}
export function Featured({ card, mi, label }: { card: Card; mi: boolean; label: string }) {
  return (
    <div className="today-featured-card">
      <div className="line">
        <b>{card.title}</b>
        <small className="mono">{total(card, mi)}</small>
      </div>
      <div className="row-sub">
        <span
          className="sq-dot"
          style={{ background: card.focus === 'Easy' ? 'var(--cobalt-bar)' : 'var(--coral)' }}
        />{' '}
        {label} · {card.focus}
      </div>
      {card.workout.blocks.length > 1 && <div className="run-outline">{outline(card, mi)}</div>}
      <div className="row-sub">{card.detail}</div>
    </div>
  );
}
