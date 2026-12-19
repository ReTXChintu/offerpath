import { useCallback, useState } from 'react';

import { MISSIONS } from './missions';
import {
  learningDay,
  loadProgress,
  saveProgress,
  swapMission,
  todaysMission,
  type MissionProgress,
} from './progress';

/** The stored progress with today's mission chosen. */
export function useMissions(now: () => Date = () => new Date()) {
  const day = learningDay(now());
  const [progress, setProgress] = useState<MissionProgress>(() => {
    const chosen = todaysMission(MISSIONS, loadProgress(), day).progress;
    saveProgress(chosen);
    return chosen;
  });

  const update = useCallback((next: MissionProgress) => {
    saveProgress(next);
    setProgress(next);
  }, []);

  const { mission } = todaysMission(MISSIONS, progress, day);
  return {
    day,
    progress,
    today: mission,
    update,
    swap: () => update(swapMission(MISSIONS, progress, day)),
  };
}
