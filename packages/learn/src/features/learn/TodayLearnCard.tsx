import { addDaysToKey, weekStart } from '@offerpath/playgrounds';
import { Button, Select } from '@offerpath/ui';

import { LearnLink, learnPaths, useLearnNavigate } from '../../context';

import { useSetGoal } from './data';
import { useLearnRoutine } from './goal';

const KIND_LABEL = {
  mission: 'Daily mission',
  continue: 'Continue where you stopped',
  review: 'Review',
  added: 'You added this for today',
  interview: 'For your next interview',
  focus: 'Your matches ask for it',
  next: 'Next on your path',
} as const;

const KIND_COLOR = {
  mission: 'var(--text-secondary)',
  continue: 'var(--primary-hover)',
  review: 'var(--warning)',
  added: 'var(--primary-hover)',
  interview: 'var(--needs-you-text)',
  focus: 'var(--primary-hover)',
  next: 'var(--text-secondary)',
} as const;

const GOALS = [10, 15, 20, 30, 45, 60];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * Today's Learn card: the minutes against the daily goal, the streak, and
 * the routine that fills the goal (docs/learn.md, design Routine.dc.html).
 */
export function TodayLearnCard() {
  const navigate = useLearnNavigate();
  const { routine, summary, goal } = useLearnRoutine();
  const setGoal = useSetGoal();
  if (!summary) return null;
  const { today, streak, goalMinutes } = summary;
  const focus = routine.items.some((i) => i.kind === 'focus') ? summary.focus : null;

  const monday = weekStart(today.date);
  const week = WEEKDAYS.map((label, i) => {
    const date = addDaysToKey(monday, i);
    const day = summary.days.find((d) => d.date === date);
    return { label: date === today.date ? 'Today' : label, date, day };
  });

  return (
    <section className="col g3" aria-labelledby="today-learn-h">
      <div className="row justify-between items-center g3 wrap">
        <div className="col g1">
          <h2 id="today-learn-h" className="t-h4" style={{ margin: 0 }}>
            {focus ? `Today's ${goalMinutes} minutes: ${focus.skill}` : 'Learn'}
          </h2>
          {focus ? (
            <span className="t-small">
              {focus.jobs} of your best matches ask for {focus.skill}, and your profile doesn&apos;t
              show it yet.
            </span>
          ) : null}
          <span className="t-small text-secondary">
            {today.minutes} / {goalMinutes} min today · streak {streak.current}{' '}
            {streak.current === 1 ? 'day' : 'days'} ({streak.freeDaysLeft} free{' '}
            {streak.freeDaysLeft === 1 ? 'day' : 'days'} left this week)
          </span>
        </div>
        <label className="row g2 items-center t-small text-secondary">
          Daily goal
          <Select
            aria-label="Daily goal in minutes"
            value={String(goalMinutes)}
            onChange={(e) => setGoal.mutate(Number(e.target.value))}
            size="sm"
          >
            {GOALS.map((m) => (
              <option key={m} value={m}>
                {m} min
              </option>
            ))}
          </Select>
        </label>
      </div>

      <ol className="col g2" style={{ margin: 0, padding: 0, listStyle: 'none' }}>
        {routine.items.map((item, i) => (
          <li key={item.key} className="row g3 items-center wrap today-learn-item">
            <span className="lp-num" aria-hidden>
              {i + 1}
            </span>
            <div className="col g1 flex-1" style={{ minWidth: 200 }}>
              <span className="t-caption" style={{ color: KIND_COLOR[item.kind] }}>
                {item.kind === 'review'
                  ? `Review · ${item.detail}`
                  : item.kind === 'interview' && goal.kind === 'interview'
                    ? `For your ${goal.label}`
                    : item.extra
                      ? `${KIND_LABEL[item.kind]} · extra, if you have time`
                      : KIND_LABEL[item.kind]}
              </span>
              <strong className="t-small">{item.title}</strong>
            </div>
            <span className="t-small text-secondary">{item.minutes} min</span>
            <Button
              size="sm"
              variant={i === 0 ? 'primary' : 'secondary'}
              onClick={() => navigate(item.target.path)}
            >
              {i === 0 ? 'Start' : 'Open'}
            </Button>
          </li>
        ))}
      </ol>
      <div className="row justify-between g3 wrap t-small text-secondary">
        <span>
          Total: {routine.minutes} min.{' '}
          {today.goalMet ? 'Goal met today.' : 'Done early? The next lesson on your path is ready.'}
        </span>
        <span className="row g4">
          <LearnLink to={learnPaths.learnPath}>Your path</LearnLink>
          <LearnLink to={learnPaths.learn}>Open Learn</LearnLink>
        </span>
      </div>
      <div
        className="lp-week"
        role="img"
        aria-label={`This week: ${week.filter((w) => w.day?.goalMet).length} days with the goal met`}
      >
        {week.map((w) => (
          <div key={w.date} className="col g1 items-center">
            <span
              className={`lp-week-day${w.day?.goalMet ? ' is-met' : w.day?.minutes ? ' is-some' : ''}${w.date === today.date ? ' is-today' : ''}`}
            />
            <span className="t-caption text-secondary">{w.label}</span>
          </div>
        ))}
      </div>
      <span className="t-caption text-muted">
        Green: goal met. One free day a week, so a missed day doesn&apos;t break your streak.
      </span>
    </section>
  );
}
