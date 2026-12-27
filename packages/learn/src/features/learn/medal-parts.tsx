import type { Medal } from '@offerpath/playgrounds';
import { Icon } from '@offerpath/ui';

/** Medals on plugin steps (the daily missions): names and the win banner. */
export const MEDAL_NAME: Record<Medal, string> = {
  BRONZE: 'Bronze',
  SILVER: 'Silver',
  GOLD: 'Gold',
};

export interface Win {
  medal: Medal;
  newBest: boolean;
}

const WIN_TEXT: Record<Medal, string> = {
  BRONZE: 'It works. Now the stretch goal: can your code do that too?',
  SILVER: 'You reached the stretch goal. Come back in three days or more for gold.',
  GOLD: 'From an empty editor, without help. This one is yours now.',
};

/** The banner for a medal won just now. */
export function MedalWin({ win }: { win: Win }) {
  return (
    <div key={win.medal} className={`mission-win medal-${win.medal.toLowerCase()}`}>
      <span className="mission-medal" aria-hidden="true">
        <Icon name="star" size={22} />
      </span>
      <div>
        <div className="t-h3">{MEDAL_NAME[win.medal]}!</div>
        {WIN_TEXT[win.medal]}
        {win.newBest ? <div className="t-small">Your fastest time so far.</div> : null}
      </div>
    </div>
  );
}
