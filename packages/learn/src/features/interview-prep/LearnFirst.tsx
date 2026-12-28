import type { PrepView } from '../../lib/interview-prep';
import { LearnTrackPanel } from '../learn/LearnTrack';

/**
 * "Learn first" is the interview's Learn track now (docs/learn.md "Learn
 * tracks"): the same lessons and progress as in Learn. The interview
 * workspace embeds `LearnTrackPanel`; this name stays for the prep page.
 */
export function LearnFirst({ prep }: { prep: PrepView }) {
  return <LearnTrackPanel prep={prep} title="Learn first" />;
}
