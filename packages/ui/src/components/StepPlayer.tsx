import { useEffect, useRef, type ReactNode } from 'react';

import { cx } from '../cx';
import { Button } from './Button';
import { StepProgress } from './Score';

export interface PlayerStep {
  id: string;
  title: ReactNode;
  /** One line under the title: what this step is and why. */
  description?: ReactNode;
  /** Shown in the step list, e.g. "15 min". */
  meta?: ReactNode;
  /** What the step shows while it is the current one. */
  content?: ReactNode;
  /** The step's own main button label (default "Next"). */
  nextLabel?: string;
  /** Can be skipped (default true). */
  skippable?: boolean;
}

/**
 * Plays a short list of steps one after another: "Start my day" (approvals,
 * review, the interview's weak answers, Learn). A segmented progress bar, the
 * current step's content, Next / Skip, and the list of steps on the side with
 * done ones ticked.
 *
 * Controlled: the page keeps `current` (0-based; `steps.length` when done)
 * and moves it in `onNext` / `onSkip` / `onBack`.
 */
export function StepPlayer({
  title = 'Your day',
  steps,
  current,
  done = [],
  onNext,
  onSkip,
  onBack,
  onExit,
  exitLabel = 'Exit',
  finished,
  busy = false,
}: {
  title?: ReactNode;
  steps: PlayerStep[];
  current: number;
  /** Ids of steps already done (skipped ones are not). */
  done?: string[];
  onNext: () => void;
  onSkip?: () => void;
  onBack?: () => void;
  onExit?: () => void;
  /** The exit button's label, e.g. "Stop for now" (default "Exit"). */
  exitLabel?: string;
  /** Shown when every step is through. */
  finished?: ReactNode;
  /** The current step's work is saving: Next waits. */
  busy?: boolean;
}) {
  const step = steps[current];
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Focus follows the step, so a screen reader hears the new one.
  useEffect(() => {
    headingRef.current?.focus();
  }, [current]);

  return (
    <section className="step-player" aria-label={typeof title === 'string' ? title : 'Steps'}>
      <div className="step-player-main">
        <div className="step-player-head">
          <span className="t-eyebrow">
            {step ? `Step ${current + 1} of ${steps.length}` : 'All done'}
          </span>
          {onExit ? (
            <Button size="sm" variant="ghost" onClick={onExit}>
              {exitLabel}
            </Button>
          ) : null}
        </div>
        <StepProgress total={steps.length} current={current} />
        {step ? (
          <>
            <h2 className="t-h2 step-player-title" tabIndex={-1} ref={headingRef}>
              {step.title}
            </h2>
            {step.description ? (
              <p className="t-body step-player-desc">{step.description}</p>
            ) : null}
            {step.content ? <div className="step-player-content">{step.content}</div> : null}
            <div className="step-player-actions">
              {onBack && current > 0 ? (
                <Button variant="ghost" onClick={onBack}>
                  Back
                </Button>
              ) : null}
              <span className="flex-1" />
              {onSkip && step.skippable !== false ? (
                <Button variant="secondary" onClick={onSkip} disabled={busy}>
                  Skip
                </Button>
              ) : null}
              <Button variant="primary" onClick={onNext} loading={busy}>
                {step.nextLabel ?? (current === steps.length - 1 ? 'Finish' : 'Next')}
              </Button>
            </div>
          </>
        ) : (
          <div className="step-player-content" ref={headingRef as never} tabIndex={-1}>
            {finished ?? <p className="t-body">That was everything for today.</p>}
          </div>
        )}
      </div>
      <ol className="step-player-list" aria-label="Steps">
        {steps.map((s, i) => {
          const isDone = done.includes(s.id);
          return (
            <li
              key={s.id}
              className={cx('step-player-item', i === current && 'is-current', isDone && 'is-done')}
              aria-current={i === current ? 'step' : undefined}
            >
              <span className="step-player-num" aria-hidden>
                {isDone ? '✓' : i + 1}
              </span>
              <span className="flex-1">
                <span className="step-player-item-title">{s.title}</span>
                {isDone ? <span className="sr-only"> (done)</span> : null}
              </span>
              {s.meta ? <span className="t-caption">{s.meta}</span> : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
