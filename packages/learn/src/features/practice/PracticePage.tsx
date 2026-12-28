import { Badge, Button, PageLayout, SidePanel } from '@offerpath/ui';

import { StatRow } from '../../components/ui';
import { LearnLink, exercisePath, learnPaths, useLearnNavigate } from '../../context';
import { useTodayRoutine, useWeakestSkills } from '../../lib/queries';
import { ChallengeList } from '../challenges/ChallengeList';
import { useLearnDark } from '../learn/theme';

const CODING_KINDS = new Set(['CODE', 'BLIND_CODE', 'DEBUG', 'PROJECT']);

const KIND_LABEL: Record<string, string> = {
  CODE: 'Exercise',
  BLIND_CODE: 'Blind coding',
  DEBUG: 'Debugging',
  PROJECT: 'Project',
};

/**
 * `/exercises` (was Practice): everything done at the keyboard outside a
 * Learn lesson. Today's coding items (exercises, blind coding, debugging,
 * projects), the daily missions, the weakest skills, then the engineering
 * challenges. Running and testing code needs no AI, so all of it works with
 * the desktop offline; only hints and reviews wait for it.
 */
export function PracticePage() {
  useLearnDark();
  const { data: routine } = useTodayRoutine();
  const { data: weakest } = useWeakestSkills();
  const navigate = useLearnNavigate();

  const coding = (routine?.items ?? []).filter(
    (item) => CODING_KINDS.has(item.kind) && item.exerciseId,
  );

  return (
    <PageLayout
      className="lp-page"
      eyebrow="Learn"
      title="Exercises"
      subtitle="Coding exercises, blind coding, projects, the daily missions and engineering challenges."
      side={
        <>
          <SidePanel eyebrow="Daily missions" title="One real bug a day">
            <p className="t-small lp-muted" style={{ margin: 0 }}>
              A 10–15 minute problem from a small app, with bronze, silver and gold. Today&apos;s is
              first on your Learn card.
            </p>
            <div>
              <LearnLink to={learnPaths.learnPlugin('missions')} className="btn btn-secondary">
                All missions
              </LearnLink>
            </div>
          </SidePanel>
          <SidePanel eyebrow="Weakest skills" title="Where to drill">
            {!weakest || weakest.length === 0 ? (
              <p className="t-small lp-muted" style={{ margin: 0 }}>
                Not enough evidence yet. This fills in once you have done a few exercises.
              </p>
            ) : (
              <div className="col g2">
                {weakest.slice(0, 5).map((skill) => (
                  <StatRow
                    key={`${skill.conceptId}-${skill.dimension}`}
                    label={`${skill.conceptName} · ${skill.technologyName}`}
                    pct={skill.value * 100}
                  />
                ))}
                <LearnLink to={learnPaths.learnPath}>Find lessons for them on your path</LearnLink>
              </div>
            )}
          </SidePanel>
        </>
      }
    >
      <section className="lp-card" aria-labelledby="ex-today-h">
        <h2 id="ex-today-h" style={{ fontSize: 17 }}>
          Coding today
        </h2>
        {coding.length === 0 ? (
          <p className="t-small lp-muted" style={{ margin: 0 }}>
            Nothing to code in today&apos;s plan. Continue a Learn lesson, or take on a challenge
            below.
          </p>
        ) : (
          <div className="col g2">
            {coding.map((item) => (
              <div key={item.id} className="lp-row">
                <div style={{ minWidth: 0 }}>
                  <strong>{item.title}</strong>
                  <div className="t-caption lp-muted">
                    {KIND_LABEL[item.kind] ?? item.kind} · {item.minutes} min
                  </div>
                </div>
                <div className="row items-center g2" style={{ flexShrink: 0 }}>
                  {item.status === 'DONE' && <Badge variant="success">Done</Badge>}
                  <Button
                    size="sm"
                    variant={item.status === 'DONE' ? 'ghost' : 'secondary'}
                    onClick={() => navigate(exercisePath(item.kind, item.exerciseId!))}
                  >
                    {item.status === 'DONE' ? 'Revisit' : 'Open'}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <ChallengeList embedded />
    </PageLayout>
  );
}
