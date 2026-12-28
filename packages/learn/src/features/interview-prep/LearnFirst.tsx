import type { PrepView } from '../../lib/interview-prep';
import { LearnTrackPanel } from '../learn/LearnTrack';

/**
 * "Learn first" is the interview's Learn track (docs/learn.md "Learn
 * tracks"): the same lessons and progress as in Learn, embedded in the
 * interview workspace's Learn first tab.
 */
export function LearnFirst({
  prep,
  initialOpenId = null,
  onPractise,
}: {
  prep: PrepView;
  /** A lesson to open at once ("Read the lesson" from the Questions tab). */
  initialOpenId?: string | null;
  /** "Practise this topic": the workspace's Questions tab, on this lesson's section. */
  onPractise?: (lessonId: string) => void;
}) {
  return (
    <LearnTrackPanel
      prep={prep}
      title="Learn first"
      initialOpenId={initialOpenId}
      onPractise={onPractise}
    />
  );
}
