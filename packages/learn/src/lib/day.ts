import type { DayPlan, DayProgress, DayTarget } from '@offerpath/playgrounds';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { learnPaths, useApi } from '../context';

/**
 * "Start my day" (the redesign's change 1): today's plan from the API
 * (`buildDayPlan`, the same on every device) and the user's place in it.
 */
export interface DayPlanView {
  date: string;
  startedAt: string | null;
  plan: DayPlan;
  progress: DayProgress;
  desktopOnline: boolean;
}

export const dayPlanKey = ['today', 'plan'] as const;

function zone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return '';
  }
}

const withZone = (path: string) => {
  const tz = zone();
  return tz ? `${path}?tz=${encodeURIComponent(tz)}` : path;
};

export function useDayPlan(enabled = true): UseQueryResult<DayPlanView> {
  const api = useApi();
  return useQuery({
    queryKey: dayPlanKey,
    queryFn: () => api<DayPlanView>(withZone('/today/plan')),
    enabled,
    staleTime: 30_000,
  });
}

/**
 * Saves the place in the plan. The page moves at once (the cache is set
 * first); the answer replaces it with the plan as it is now.
 */
export function useSaveDayProgress() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (progress: DayProgress) =>
      api<DayPlanView>(withZone('/today/plan/progress'), { method: 'PUT', body: progress }),
    onMutate: (progress) => {
      const before = queryClient.getQueryData<DayPlanView>(dayPlanKey);
      if (before) queryClient.setQueryData(dayPlanKey, { ...before, progress });
      return { before };
    },
    onError: (_e, _p, context) => {
      if (context?.before) queryClient.setQueryData(dayPlanKey, context.before);
    },
    onSuccess: (view) => {
      queryClient.setQueryData(dayPlanKey, view);
      void queryClient.invalidateQueries({ queryKey: ['today'], exact: true });
    },
  });
}

/** The page a plan step or item opens, on the desktop and the web app alike. */
export function dayTargetPath(target: DayTarget): string {
  switch (target.kind) {
    case 'review-queue':
      return '/review-queue';
    case 'application':
      return learnPaths.application(target.applicationId);
    case 'learn-step':
      return learnPaths.learnLesson(target.pluginId, target.lessonId, target.stepId);
    case 'prep':
      return learnPaths.interviewPrep(target.prepId);
  }
}

/** Today's address with Start my day in view (the morning notification opens it). */
export const START_MY_DAY_PATH = '/?day=open';
