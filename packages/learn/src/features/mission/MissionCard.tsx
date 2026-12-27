import { DAILY_PLUGIN_ID, goldIsOpen } from '@offerpath/playgrounds';
import { Badge, Button, Icon } from '@offerpath/ui';

import { InlineMarkdown } from '../../components/Markdown';
import { learnPaths, useLearnNavigate } from '../../context';
import {
  useCatalogue,
  useLearnSummary,
  usePlugin,
  useProgressMap,
  useSwapMission,
} from '../learn/data';
import { readDraft } from '../learn/drafts';
import { MEDAL_NAME } from '../learn/medal-parts';

/** A mission step's page: `/learn/missions/<mission>/<step>`. */
export const missionPath = (stepKey: string) => {
  const [lessonId, stepId] = stepKey.split('/');
  return learnPaths.learnLesson(DAILY_PLUGIN_ID, lessonId!, stepId);
};

/**
 * Today's one mission, the first thing on the Today page: a step of the
 * missions plugin, picked by the API for the learning day (the same on
 * every device), with the medals won so far (docs/daily-mission.md).
 */
export function MissionCard() {
  const navigate = useLearnNavigate();
  const summary = useLearnSummary();
  const plugin = useCatalogue().find((p) => p.manifest.id === DAILY_PLUGIN_ID);
  const progress = useProgressMap(DAILY_PLUGIN_ID);
  const files = usePlugin(DAILY_PLUGIN_ID);
  const swap = useSwapMission();
  const key = summary.data?.mission;
  const day = summary.data?.today.date ?? '';
  const lesson = plugin?.lessons.find((l) => l.steps.some((s) => s.key === key));
  if (!plugin || !key || !lesson) return null;

  const record = progress.get(key);
  const gold = goldIsOpen(record, day);
  const doneToday = [...progress.values()].some(
    (p) => p.bronzeOn === day || p.silverOn === day || p.goldOn === day,
  );
  const started = !record?.medal && readDraft(DAILY_PLUGIN_ID, key) !== null;
  // The story is the task's first paragraph.
  const task = files.data?.lessons.find((l) => l.id === lesson.id)?.steps[0]?.task ?? '';
  const story = task.split(/\n\s*\n/)[0] ?? '';

  return (
    <div className="mission-card">
      <div className="row items-center g2 wrap mb2">
        <span className="t-eyebrow">{doneToday ? 'Done for today' : "Today's mission"}</span>
        {lesson.group ? <Badge size="sm">{lesson.group}</Badge> : null}
        <span className="t-caption row items-center g1">
          <Icon name="clock" size={12} /> about {lesson.minutes ?? 10} min
        </span>
        {gold ? (
          <Badge size="sm" variant="warning" icon="star">
            Gold run
          </Badge>
        ) : null}
      </div>
      <h2 className="mission-title">{lesson.title}</h2>
      {story ? (
        <p className="mission-story">
          <InlineMarkdown content={story} />
        </p>
      ) : null}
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
          onClick={() => navigate(missionPath(key))}
        >
          {doneToday ? 'Open it again' : started ? 'Carry on' : 'Solve it'}
        </Button>
        <Button variant="ghost" loading={swap.isPending} onClick={() => swap.mutate()}>
          {doneToday ? 'One more' : 'Give me another one'}
        </Button>
      </div>
      <ul className="mission-shelf" aria-label="All missions">
        {plugin.lessons.flatMap((l) =>
          l.steps.map((s) => {
            const medal = progress.get(s.key)?.medal ?? null;
            const label = `${l.title}: ${medal ? MEDAL_NAME[medal].toLowerCase() : 'not solved yet'}`;
            return (
              <li key={s.key}>
                <button
                  type="button"
                  className={`mission-dot ${medal ? `medal-${medal.toLowerCase()}` : ''}`}
                  aria-label={label}
                  title={label}
                  onClick={() => navigate(missionPath(s.key))}
                />
              </li>
            );
          }),
        )}
      </ul>
    </div>
  );
}
