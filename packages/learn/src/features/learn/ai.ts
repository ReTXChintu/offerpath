import type { CheckResult, Lesson, Plugin, Step } from '@offerpath/playgrounds';
import type { HintKind } from '@offerpath/types';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { useApi } from '../../context';
import { ApiError } from '../../lib/api';

import { deviceZone } from './data';

/**
 * Offerpath AI in a lesson (docs/learn.md, plan section 5). The API runs
 * every call on the user's desktop Claude first, then their OpenAI key with
 * a daily cap; every answer comes back through the tutor policy's guard.
 */

export type AiSource = 'desktop' | 'openai';

export interface LearnAiView {
  cap: number;
  usedToday: number;
  source: AiSource | null;
}

export interface StepContext {
  pluginTitle: string;
  lessonTitle: string;
  stepTitle: string;
  language?: string | null;
  concept?: string | null;
  task?: string | null;
  interview?: string | null;
}

export interface FailedCheckInput {
  label: string;
  expected?: string | null;
  got?: string | null;
  message?: string | null;
}

export interface LineCorrection {
  quote: string;
  problem: string;
  better: string;
}

export interface TutorReply {
  message: string;
  question: string | null;
  redacted: boolean;
  source: AiSource;
}

export interface AskReply {
  answer: string;
  redacted: boolean;
  source: AiSource;
}

export interface ReviewReply {
  summary: string;
  lines: LineCorrection[];
  redacted: boolean;
  source: AiSource;
}

export interface ExplainReply {
  id: string;
  score: number;
  covered: string[];
  missed: string[];
  corrections: LineCorrection[];
  feedback: string;
  strongerAnswer: string | null;
  /** A low explain-back put the step in review. */
  review: boolean;
  source: AiSource;
}

export type ExplainMode = 'explain-back' | 'say-it';

export const learnAiKey = ['learn', 'ai'] as const;

export function stepContext(plugin: Plugin, lesson: Lesson, step: Step): StepContext {
  return {
    pluginTitle: plugin.manifest.title,
    lessonTitle: lesson.title,
    stepTitle: step.title,
    language: step.lang ?? null,
    concept: (step.concept ?? lesson.concept ?? '').slice(0, 6_000) || null,
    task: step.task?.slice(0, 4_000) ?? null,
    interview: step.interview?.slice(0, 2_000) ?? null,
  };
}

/** The first red check, as the AI is told it. */
export function firstFailure(checks: CheckResult[] | undefined): FailedCheckInput | null {
  const c = checks?.find((x) => !x.ok);
  if (!c) return null;
  return {
    label: c.label.slice(0, 300),
    expected: c.expected?.slice(0, 1_000) ?? null,
    got: c.got?.slice(0, 1_000) ?? null,
    message: c.message?.slice(0, 1_000) ?? null,
  };
}

/** The daily cap was reached: a sentence to show, not an error. */
export function isCapReached(error: unknown): boolean {
  return error instanceof ApiError && error.status === 429;
}

export function useLearnAi(): UseQueryResult<LearnAiView> {
  const api = useApi();
  return useQuery({
    queryKey: learnAiKey,
    queryFn: () => {
      const tz = deviceZone();
      return api<LearnAiView>(`/playgrounds/ai${tz ? `?tz=${encodeURIComponent(tz)}` : ''}`);
    },
    staleTime: 30_000,
  });
}

export function useSetLearnAiCap() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (cap: number) =>
      api<LearnAiView>('/playgrounds/ai', { method: 'PUT', body: { cap, tz: deviceZone() } }),
    onSuccess: (view) => queryClient.setQueryData(learnAiKey, view),
  });
}

/** One POST to a step's AI endpoint; the cap count is refreshed after it. */
function useStepAi<TInput extends object, TReply>(
  pluginId: string,
  stepKey: string,
  endpoint: 'tutor' | 'ask' | 'review-code' | 'explain',
) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: TInput) => {
      const [lessonId, stepId] = stepKey.split('/');
      return api<TReply>(
        `/playgrounds/${encodeURIComponent(pluginId)}/steps/${encodeURIComponent(lessonId!)}/${encodeURIComponent(stepId!)}/${endpoint}`,
        { method: 'POST', body: { ...input, tz: deviceZone() } },
      );
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: learnAiKey }),
  });
}

export interface TutorInput {
  kind: HintKind;
  step: StepContext;
  code?: string | null;
  failedCheck?: FailedCheckInput | null;
  priorHints?: { kind: HintKind; response: string }[];
}

export const useTutor = (pluginId: string, stepKey: string) =>
  useStepAi<TutorInput, TutorReply>(pluginId, stepKey, 'tutor');

export interface AskInput {
  step: StepContext;
  question: string;
  code?: string | null;
  failedChecks?: FailedCheckInput[];
  history?: { role: 'user' | 'assistant'; content: string }[];
}

export const useAskLesson = (pluginId: string, stepKey: string) =>
  useStepAi<AskInput, AskReply>(pluginId, stepKey, 'ask');

export const useReviewCode = (pluginId: string, stepKey: string) =>
  useStepAi<{ step: StepContext; code: string; solution?: string | null }, ReviewReply>(
    pluginId,
    stepKey,
    'review-code',
  );

export interface ExplainInput {
  step: StepContext;
  mode: ExplainMode;
  question: string;
  keyPoints: string[];
  answer: string;
  spoken: boolean;
}

export function useExplain(pluginId: string, stepKey: string) {
  const queryClient = useQueryClient();
  const mutation = useStepAi<ExplainInput, ExplainReply>(pluginId, stepKey, 'explain');
  return {
    ...mutation,
    mutate: (input: ExplainInput, options?: Parameters<typeof mutation.mutate>[1]) =>
      mutation.mutate(input, {
        ...options,
        onSuccess: (...args) => {
          // A low explain-back (or a weak "Practise saying it") adds a card to Review.
          if (args[0].review) {
            void queryClient.invalidateQueries({ queryKey: ['learn', 'summary'] });
            void queryClient.invalidateQueries({ queryKey: ['review', 'queue'] });
          }
          options?.onSuccess?.(...args);
        },
      }),
  };
}

/** The interview-style question for explain-back and Practise saying it (plan section 2). */
export function explainQuestion(
  lesson: Lesson,
  step: Step,
  mode: ExplainMode,
): { question: string; keyPoints: string[] } {
  if (mode === 'say-it') {
    return {
      question: `In an interview, say this in your own words: ${step.title}.`,
      keyPoints: step.interview ? [step.interview.replace(/\s+/g, ' ').trim()] : [],
    };
  }
  if (step.kind === 'explain' && step.prompt) {
    return { question: step.prompt, keyPoints: step.keyPoints };
  }
  const points = [lesson.interview, ...lesson.steps.map((s) => s.interview)]
    .filter((p): p is string => !!p && p.trim().length > 0)
    .map((p) => p.replace(/\s+/g, ' ').trim());
  return {
    question: `Explain ${lesson.title.toLowerCase()} to an interviewer: what it is, when you use it, and one thing to watch out for.`,
    keyPoints: [...new Set(points)].slice(0, 6),
  };
}
