import type { ReactNode } from 'react';

import { cx } from '../cx';

/** How a 0..1 score reads: never colour alone, always a number and a word. */
export type ScoreLevel = 'strong' | 'almost' | 'missed';

/** ≥ 0.8 strong, ≥ 0.5 almost, below that missed (canvas: 9/10 Strong, 6/10 Almost, 3/10 Missed). */
export function scoreLevel(score: number, outOf = 10): ScoreLevel {
  const ratio = outOf > 0 ? score / outOf : 0;
  if (ratio >= 0.8) return 'strong';
  if (ratio >= 0.5) return 'almost';
  return 'missed';
}

const LEVEL_WORD: Record<ScoreLevel, string> = {
  strong: 'Strong',
  almost: 'Almost',
  missed: 'Missed',
};

/**
 * A graded answer's score: "9/10 Strong", "6/10 Almost", "3/10 Missed". The
 * colour follows the level; the number and the word carry the meaning.
 */
export function ScoreChip({
  score,
  outOf = 10,
  label,
  size = 'md',
}: {
  score: number;
  outOf?: number;
  /** Overrides the word ("Strong" / "Almost" / "Missed"). */
  label?: ReactNode;
  size?: 'sm' | 'md';
}) {
  const level = scoreLevel(score, outOf);
  const shown = Number.isInteger(score) ? score : score.toFixed(1);
  return (
    <span
      className={cx('score-chip', `score-${level}`, size === 'sm' && 'score-chip-sm')}
      data-level={level}
    >
      <span className="score-chip-value">
        {shown}/{outOf}
      </span>
      {label ?? LEVEL_WORD[level]}
    </span>
  );
}

/** A job's match, 0-100: "86 match" in an outlined pill. */
export function MatchChip({ value, label = 'match' }: { value: number; label?: ReactNode }) {
  return (
    <span className="match-chip" title={`Match ${value} of 100`}>
      <strong>{Math.round(value)}</strong>
      {label}
    </span>
  );
}

/**
 * A count of things waiting. `gold` (the default) means "needs you"; neutral
 * counts are grey.
 */
export function CountBadge({
  count,
  tone = 'gold',
  label,
}: {
  count: number | string;
  tone?: 'gold' | 'neutral';
  /** Screen-reader text, e.g. "3 waiting". */
  label?: string;
}) {
  const shown = typeof count === 'number' && count > 99 ? '99+' : count;
  return (
    <span className={cx('count-pill', tone === 'gold' && 'count-pill-gold')} aria-label={label}>
      {shown}
    </span>
  );
}

/** "Step 3 of 5" as segments: done steps green, the current one blue, the rest grey. */
export function StepProgress({
  total,
  current,
  label,
}: {
  total: number;
  /** 0-based index of the current step; `total` when all are done. */
  current: number;
  label?: string;
}) {
  return (
    <div
      className="step-progress"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={Math.min(current, total)}
      aria-label={label ?? `Step ${Math.min(current + 1, total)} of ${total}`}
    >
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={cx('step-seg', i < current && 'is-done', i === current && 'is-current')}
        />
      ))}
    </div>
  );
}
