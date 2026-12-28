import type {
  ReviewCardView,
  ReviewGradeChoice,
  ReviewQueueView,
  ReviewSource,
} from '@offerpath/playgrounds';
import type { CataloguePlugin } from '@offerpath/plugins';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { learnPaths, useApi } from '../../context';
import { learnKeys } from '../learn/data';
import { findRef } from '../learn/outline';

/** The one Review queue (docs/learn.md "The Review queue"). */
export const reviewKeys = { queue: ['review', 'queue'] as const };

export function useReviewQueue(
  options: { enabled?: boolean } = {},
): UseQueryResult<ReviewQueueView> {
  const api = useApi();
  return useQuery({
    queryKey: reviewKeys.queue,
    queryFn: () => api<ReviewQueueView>('/review/queue'),
    staleTime: 30_000,
    enabled: options.enabled ?? true,
  });
}

export interface GradeReply {
  card: ReviewCardView | null;
  graduated: boolean;
  nextDueAt: string | null;
  correct?: boolean;
  correctIndex?: number;
}

/** Missed, Almost or Got it (or a choice on a recall card): SM-2 on the server. */
export function useGradeCard() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; grade?: ReviewGradeChoice; choice?: number }) =>
      api<GradeReply>(`/review/cards/${encodeURIComponent(id)}/grade`, {
        method: 'POST',
        body,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: reviewKeys.queue });
    },
  });
}

export function useRemoveCard() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api<void>(`/review/cards/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: reviewKeys.queue });
      void queryClient.invalidateQueries({ queryKey: learnKeys.summary });
    },
  });
}

export const SOURCE_NAME: Record<ReviewSource, string> = {
  plugin: 'Lessons',
  prep: 'Prep answers',
  mock: 'Mock interviews',
  explain: 'Explain it back',
  practice: 'Practice',
  recall: 'Recall',
};

/** What a card shows, with a plugin step's titles filled in from the catalogue. */
export interface ShownCard {
  view: ReviewCardView;
  title: string;
  prompt: string;
  sourceLabel: string;
  /** Where "Retry" goes; null when there is nowhere to go. */
  retry: { path: string; label: string } | null;
  /** Plugin steps are reviewed by passing the step again. */
  byStep: boolean;
}

export function showCard(view: ReviewCardView, plugins: CataloguePlugin[]): ShownCard | null {
  const card = view.card;
  if (view.source === 'plugin') {
    const plugin = plugins.find((p) => p.manifest.id === view.pluginId);
    const ref = plugin ? findRef(plugin, view.stepId) : null;
    // A step of a plugin this app doesn't have (removed, or newer): skip it.
    if (!ref) return null;
    return {
      view,
      title: card?.title ?? ref.step.title,
      prompt:
        card?.prompt ??
        `${ref.lesson.title}: do “${ref.step.title}” again from the starter${view.hasVariant ? ', on new data' : ''}.`,
      sourceLabel: `${card?.sourceLabel ?? reasonLabel(view.reason)} · ${ref.plugin.manifest.title}`,
      retry: {
        path: learnPaths.learnLesson(ref.plugin.manifest.id, ref.lesson.id, ref.step.id),
        label: 'Do the step again',
      },
      byStep: true,
    };
  }
  if (!card) return null;
  return {
    view,
    title: card.title,
    prompt: card.prompt,
    sourceLabel: card.sourceLabel,
    retry: retryOf(card.link ?? null),
    byStep: false,
  };
}

function retryOf(link: NonNullable<ReviewCardView['card']>['link']): ShownCard['retry'] {
  if (!link) return null;
  switch (link.kind) {
    case 'step':
      return {
        path: learnPaths.learnLesson(link.pluginId, link.lessonId, link.stepId),
        label: 'Open the lesson',
      };
    case 'prep-question':
      return {
        path: learnPaths.interviewPrep(link.prepId, 'questions'),
        label: 'Answer it again in the interview',
      };
    case 'mock':
      return { path: learnPaths.mockInterview(link.interviewId), label: 'Open the mock report' };
    case 'path':
      return { path: link.path, label: link.label ?? 'Open it' };
  }
}

function reasonLabel(reason: string): string {
  switch (reason) {
    case 'FAILED':
      return 'From a lesson: red checks';
    case 'HINT':
      return 'From a lesson: you used a hint';
    case 'SOLUTION':
      return 'From a lesson: you saw the solution';
    case 'EXPLAIN_LOW':
      return 'From explain it back';
    case 'UPDATED':
      return 'The lesson changed';
    default:
      return 'From a lesson';
  }
}

/** "tomorrow", "in 3 days", "today". */
export function dueLabel(iso: string, now = Date.now()): string {
  const days = Math.ceil((new Date(iso).getTime() - now) / 86_400_000);
  if (days <= 0) return 'due now';
  if (days === 1) return 'tomorrow';
  return `in ${days} days`;
}
