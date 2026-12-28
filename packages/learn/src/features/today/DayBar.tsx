import { currentDayStep } from '@offerpath/playgrounds';
import { Button, Icon } from '@offerpath/ui';

import { learnPaths, useLearnNavigate } from '../../context';
import { useDayPlan } from '../../lib/day';

/**
 * The slim bar at the top of every other page while "Start my day" plays:
 * which step, and the way back to it. Nothing while the day is not playing.
 */
export function DayBar({
  hidden = false,
  enabled = true,
}: {
  hidden?: boolean;
  enabled?: boolean;
}) {
  const navigate = useLearnNavigate();
  const { data } = useDayPlan(enabled);
  if (hidden || !data) return null;
  const step = currentDayStep(data.plan, data.progress);
  if (!step) return null;
  const index = data.plan.steps.findIndex((s) => s.id === step.id);
  return (
    <div className="day-bar" role="status">
      <Icon name="play" size={14} />
      <span className="day-bar-text">
        <strong>Your day</strong> · step {index + 1} of {data.plan.steps.length}: {step.title}
      </span>
      <Button size="sm" variant="secondary" onClick={() => navigate(learnPaths.today)}>
        Back to my day
      </Button>
    </div>
  );
}
