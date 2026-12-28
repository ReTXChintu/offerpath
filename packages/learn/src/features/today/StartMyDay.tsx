import {
  backDay,
  currentDayStep,
  dayStepsThrough,
  moveDay,
  pauseDay,
  startDay,
  type DayItem,
  type DayPlan,
  type DayProgress,
  type DayStep,
} from '@offerpath/playgrounds';
import { Button, ScoreChip, StepPlayer, type PlayerStep } from '@offerpath/ui';
import { useEffect, useRef } from 'react';

import { RequestError } from '../../components/AiOffline';
import { useLearnNavigate, useSurface } from '../../context';
import { dayTargetPath, useDayPlan, useSaveDayProgress } from '../../lib/day';

/** What each step is for, in one line, on the step's own page. */
const WHY: Record<DayStep['id'], string> = {
  'needs-you':
    'Each application is approved, answered or finished on its own page. Nothing is sent from here.',
  review: 'Cards from your mistakes, due today. Open the first one and work down the list.',
  interview:
    'Answer these again in the interview workspace. Each new answer is graded line by line.',
  learn: 'Your Learn routine: the daily mission, the step you left, then the next lessons.',
};

const OPEN_LABEL: Record<DayStep['id'], string> = {
  'needs-you': 'Open the review queue',
  review: 'Start review',
  interview: 'Open the workspace',
  learn: 'Start',
};

/** Per surface, what still works while the desktop is away. */
function offlineNote(step: DayStep, surface: 'desktop' | 'web', online: boolean): string | null {
  if (online || surface === 'desktop') return null;
  if (step.id === 'needs-you')
    return 'Your desktop is offline: approving here sends it to the desktop’s queue, which runs it when it is back.';
  if (step.id === 'interview')
    return 'Answer by typing now. Grading waits for your desktop, unless your own AI key answers.';
  if (step.id === 'learn') return 'Lessons run in the browser. Checks work without the desktop.';
  return null;
}

function ItemRow({ item, onOpen }: { item: DayItem; onOpen: () => void }) {
  return (
    <li className="day-item">
      <div className="col g1" style={{ minWidth: 0 }}>
        <strong className="t-small">{item.title}</strong>
        {item.detail && (item.score ?? null) === null ? (
          <span className="t-caption text-secondary">{item.detail}</span>
        ) : null}
      </div>
      {typeof item.score === 'number' ? <ScoreChip score={item.score} size="sm" /> : null}
      <Button size="sm" variant="secondary" onClick={onOpen}>
        Open
      </Button>
    </li>
  );
}

function StepBody({
  step,
  surface,
  online,
}: {
  step: DayStep;
  surface: 'desktop' | 'web';
  online: boolean;
}) {
  const navigate = useLearnNavigate();
  const note = offlineNote(step, surface, online);
  return (
    <div className="col g3">
      <p className="t-small text-secondary" style={{ margin: 0 }}>
        {WHY[step.id]}
      </p>
      {note ? (
        <p className="t-small day-note" role="note">
          {note}
        </p>
      ) : null}
      <ul className="day-items" aria-label={`${step.title}: what is in it`}>
        {step.items.map((item) => (
          <ItemRow key={item.key} item={item} onOpen={() => navigate(dayTargetPath(item.target))} />
        ))}
      </ul>
      <div>
        <Button variant="primary" onClick={() => navigate(dayTargetPath(step.target))}>
          {OPEN_LABEL[step.id]}
        </Button>
      </div>
    </div>
  );
}

function PlanList({ plan, progress }: { plan: DayPlan; progress: DayProgress }) {
  return (
    <ol className="day-list" aria-label="Your day">
      {plan.steps.map((step, i) => {
        const done = progress.done.includes(step.id);
        const skipped = progress.skipped.includes(step.id);
        return (
          <li
            key={step.id}
            className={`day-row${done ? ' is-done' : ''}${step.id === 'needs-you' ? ' is-needs-you' : ''}`}
          >
            <span className="day-num" aria-hidden>
              {done ? '✓' : i + 1}
            </span>
            <div style={{ minWidth: 0 }}>
              <div className="day-row-title">
                {step.title}
                {done ? <span className="sr-only"> (done)</span> : null}
                {skipped ? <span className="t-caption text-muted"> · skipped</span> : null}
              </div>
              <div className="t-small text-secondary day-row-detail">{step.detail}</div>
            </div>
            <span className="t-small text-secondary">{step.minutes} min</span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * "Start my day" (the redesign's change 1): Today's one plan of about 35
 * minutes, played like a list the user can pause. Each step opens its page
 * and the user comes back here (or to the bar at the top of other pages);
 * Skip, Back and "Stop for now" keep the place on every device. It never
 * starts by itself: only the user's own press does.
 */
export function StartMyDay() {
  const surface = useSurface();
  const { data, error, refetch } = useDayPlan();
  const save = useSaveDayProgress();
  const startRef = useRef<HTMLButtonElement>(null);

  // The morning notification opens Today with `?day=open`: the button gets
  // the focus, ready for one press. The day does not start by itself.
  useEffect(() => {
    if (!data) return;
    try {
      if (new URLSearchParams(window.location.search).get('day') === 'open') {
        startRef.current?.focus();
        startRef.current?.scrollIntoView?.({ block: 'center' });
      }
    } catch {
      // No location (tests): nothing to do.
    }
  }, [data]);

  if (!data) {
    if (!error) return <section className="day-card" aria-busy="true" />;
    return (
      <section className="day-card">
        <h2 className="t-h2" style={{ margin: 0 }}>
          Your day
        </h2>
        <p className="t-small text-secondary">The plan did not load.</p>
        <div>
          <Button size="sm" onClick={() => void refetch()}>
            Try again
          </Button>
        </div>
      </section>
    );
  }

  const { plan, progress } = data;
  const step = currentDayStep(plan, progress);
  const set = (next: DayProgress) => save.mutate(next);

  if (step) {
    const index = plan.steps.findIndex((s) => s.id === step.id);
    const steps: PlayerStep[] = plan.steps.map((s) => ({
      id: s.id,
      title: s.title,
      description: s.detail,
      meta: `${s.minutes} min`,
      content: <StepBody step={s} surface={surface} online={data.desktopOnline} />,
      nextLabel: s === plan.steps.at(-1) ? 'Done, finish my day' : 'Done, next',
    }));
    // A step that left the plan counts as through.
    const progressNow = { ...progress, current: step.id };
    return (
      <div className="col g2">
        <StepPlayer
          title="Your day"
          steps={steps}
          current={index}
          done={progress.done}
          onNext={() => set(moveDay(plan, progressNow, 'done'))}
          onSkip={() => set(moveDay(plan, progressNow, 'skip'))}
          onBack={() => set(backDay(plan, progressNow))}
          onExit={() => set(pauseDay(progressNow))}
          exitLabel="Stop for now"
        />
        <RequestError error={save.error} />
      </div>
    );
  }

  const through = dayStepsThrough(plan, progress);
  const finished = progress.finished || (through === plan.steps.length && through > 0);
  const begun = through > 0;

  return (
    <section className="day-card" aria-labelledby="day-h">
      <div className="day-card-head">
        <div style={{ minWidth: 0 }}>
          <h2 id="day-h" className="t-h2" style={{ margin: 0 }}>
            {finished
              ? 'Your day is done'
              : begun
                ? `Your day · ${through} of ${plan.steps.length} done`
                : `Your day · ${plan.minutes} min`}
          </h2>
          <div className="t-small text-secondary mt1">
            {plan.steps.length === 0
              ? 'Nothing waits for you today. Open Learn for the next lesson on your path.'
              : finished
                ? 'Everything on today’s plan is through. Tomorrow’s plan is ready in the morning.'
                : (plan.note ?? 'Needs you first, then review, the interview, and Learn.')}
          </div>
        </div>
        {plan.steps.length > 0 && !finished ? (
          <Button
            ref={startRef}
            variant="highlight"
            size="lg"
            icon="play"
            loading={save.isPending}
            onClick={() => set(startDay(plan, progress))}
          >
            {begun ? 'Continue my day' : 'Start my day'}
          </Button>
        ) : null}
      </div>
      {plan.steps.length > 0 ? <PlanList plan={plan} progress={progress} /> : null}
      {plan.steps.length > 0 && !finished ? (
        <div className="t-caption text-secondary">
          You can skip any step or stop and carry on later today, on any device.
        </div>
      ) : null}
      <RequestError error={save.error} />
    </section>
  );
}
