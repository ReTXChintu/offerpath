import { Badge, Button, Icon } from '@offerpath/ui';

import { InlineMarkdown } from '../../components/Markdown';
import { learnPaths, useLearnNavigate } from '../../context';
import { MISSIONS } from './missions';
import { goldIsOpen, type Medal } from './progress';
import { useMissions } from './useMissions';

export const MEDAL_NAME: Record<Medal, string> = {
  BRONZE: 'Bronze',
  SILVER: 'Silver',
  GOLD: 'Gold',
};

/** Today's one mission: the first thing on the Today page. */
export function MissionCard() {
  const navigate = useLearnNavigate();
  const { day, progress, today, swap } = useMissions();
  const record = progress.records[today.id];
  const gold = goldIsOpen(record, day);
  const doneToday = progress.days.includes(day);
  const started = !record?.medal && record?.draft !== undefined && record.draft !== today.starter;

  return (
    <div className="mission-card">
      <div className="row items-center g2 wrap mb2">
        <span className="t-eyebrow">{doneToday ? 'Done for today' : "Today's mission"}</span>
        <Badge size="sm">{today.app}</Badge>
        <span className="t-caption row items-center g1">
          <Icon name="clock" size={12} /> about {today.minutes} min
        </span>
        {gold ? (
          <Badge size="sm" variant="warning" icon="star">
            Gold run
          </Badge>
        ) : null}
      </div>
      <h2 className="mission-title">{today.title}</h2>
      <p className="mission-story">
        <InlineMarkdown content={today.story} />
      </p>
      {gold ? (
        <p className="t-small mb3">
          You have solved this one before. Do it again from an empty editor, without hints, for
          gold.
        </p>
      ) : null}
      <div className="row items-center g2 wrap">
        <Button
          variant={doneToday ? 'secondary' : 'primary'}
          size="lg"
          icon="play"
          onClick={() => navigate(learnPaths.mission(today.id))}
        >
          {doneToday
            ? 'Open it again'
            : started
              ? 'Carry on'
              : today.kind === 'FIX'
                ? 'Find the bug'
                : 'Solve it'}
        </Button>
        <Button variant="ghost" onClick={swap}>
          {doneToday ? 'One more' : 'Give me another one'}
        </Button>
      </div>
      <ul className="mission-shelf" aria-label="All missions">
        {MISSIONS.map((m) => {
          const medal = progress.records[m.id]?.medal ?? null;
          const label = `${m.title}: ${medal ? MEDAL_NAME[medal].toLowerCase() : 'not solved yet'}`;
          return (
            <li key={m.id}>
              <button
                type="button"
                className={`mission-dot ${medal ? `medal-${medal.toLowerCase()}` : ''}`}
                aria-label={label}
                title={label}
                onClick={() => navigate(learnPaths.mission(m.id))}
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
