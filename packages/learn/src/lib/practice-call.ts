import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useApi, type ApiRequest } from '../context';

import { ApiError } from './api';

/**
 * Practice call (`docs/practice-call.md`): a practice interview with a
 * friend over a WhatsApp or Teams call. The desktop hears both sides on
 * separate channels (the call's sound is the friend, the microphone is the
 * user); after the user has answered a question, it shows feedback on
 * their own answer, and after the call a full review. Never an answer
 * before the user's own. The API's types and calls; the call itself is in
 * `lib/practice-call/`.
 */

export type PracticeCallStatus = 'ACTIVE' | 'ENDED';

export interface Correction {
  quote: string;
  problem: string;
  better: string;
}

export interface ExchangeFeedback {
  covered: string[];
  missed: string[];
  mistakes: string[];
  feedback: string | null;
  /** What a strong answer covers (unanswered questions, in the review). */
  keyPoints?: string[];
}

export interface PracticeExchange {
  id: string;
  order: number;
  question: string;
  /** The user's own words; '' when they didn't answer. */
  answer: string;
  score: number | null;
  topic: string | null;
  corrections: Correction[];
  feedback: ExchangeFeedback | null;
  improvedAnswer: string | null;
  prepQuestionId: string | null;
  createdAt: string;
}

export interface CallSummary {
  answered: number;
  unanswered: number;
  averageScore: number | null;
  weakestTopics: { topic: string; averageScore: number; questions: number }[];
}

export interface PracticeCallView {
  id: string;
  prepId: string | null;
  title: string;
  status: PracticeCallStatus;
  startedAt: string;
  endedAt: string | null;
  exchanges: PracticeExchange[];
  summary: CallSummary;
  /** The review is being written right now. */
  reviewPending: boolean;
  /** Ended, and some grades or stronger answers are still missing. */
  reviewIncomplete: boolean;
}

export interface PracticeCallSummary {
  id: string;
  prepId: string | null;
  title: string;
  status: PracticeCallStatus;
  startedAt: string;
  endedAt: string | null;
  questions: number;
  answered: number;
  averageScore: number | null;
}

export interface TranscriptionPass {
  /** `ek_...`: a short-lived OpenAI client secret, never the user's key. */
  clientSecret: string;
  expiresAt: string;
  model: string;
  /** `wss://api.openai.com/v1/realtime?intent=transcription` */
  url: string;
}

export interface TranscriptionPasses {
  friend: TranscriptionPass;
  you: TranscriptionPass;
}

export interface GradeResult {
  exchange: PracticeExchange;
  /** Why it has no grade yet (the AI is offline); graded in the review instead. */
  gradeError: string | null;
}

export interface GradeInput {
  question: string;
  answer: string;
  speechMs?: number | null;
  exchangeId?: string | null;
}

/** The reminder shown when a call starts. */
export const CONSENT_REMINDER = 'Tell your partner this call is transcribed by AI.';

/** What the setup says about headphones. */
export const HEADPHONES_NOTE =
  "Wear headphones, so your partner's voice comes only from the call and never into your microphone.";

/** What macOS and Linux say. */
export const WINDOWS_ONLY_MESSAGE = 'Practice call needs Windows for now.';

/** The sentence for a failed call to the API. */
export function callErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 0) return error.message;
    const detail = error.problem.detail?.trim() ?? '';
    if (error.status === 503 || error.kind === 'ai-unavailable') {
      return detail.length > 0 ? detail : "OpenAI didn't answer.";
    }
    return detail.length > 0 && error.status !== 400 ? detail : error.message;
  }
  if (error instanceof Error && error.message) return error.message;
  return "Couldn't reach the Offerpath server. Check your connection.";
}

const callPath = (id: string) => `/practice-calls/${encodeURIComponent(id)}`;

/** The practice-call calls, over the learning pages' client. */
export function practiceCallApi(api: ApiRequest) {
  return {
    ready: () => api<{ ready: boolean; reason: string | null }>('/practice-calls/ready'),
    list: async () => (await api<{ calls: PracticeCallSummary[] }>('/practice-calls')).calls ?? [],
    start: (input: { prepId?: string | null; title?: string }) => {
      const title = input.title?.trim() ?? '';
      return api<PracticeCallView>('/practice-calls', {
        method: 'POST',
        body: {
          ...(input.prepId ? { prepId: input.prepId } : {}),
          ...(title ? { title } : {}),
        },
      });
    },
    get: (id: string) => api<PracticeCallView>(callPath(id)),
    transcription: (id: string) =>
      api<TranscriptionPasses>(`${callPath(id)}/transcription`, { method: 'POST' }),
    grade: (id: string, input: GradeInput) =>
      api<GradeResult>(`${callPath(id)}/exchanges`, {
        method: 'POST',
        body: {
          question: input.question.trim().slice(0, 2000),
          answer: input.answer.trim().slice(0, 8000),
          ...(input.speechMs !== null && input.speechMs !== undefined
            ? { speechMs: Math.round(input.speechMs) }
            : {}),
          ...(input.exchangeId ? { exchangeId: input.exchangeId } : {}),
        },
      }),
    addToPrep: (id: string, exchangeId: string) =>
      api<PracticeExchange>(
        `${callPath(id)}/exchanges/${encodeURIComponent(exchangeId)}/add-to-prep`,
        { method: 'POST' },
      ),
    end: (id: string) => api<PracticeCallView>(`${callPath(id)}/end`, { method: 'POST' }),
    remove: (id: string) => api<void>(callPath(id), { method: 'DELETE' }),
  };
}

export type PracticeCallApi = ReturnType<typeof practiceCallApi>;

export const practiceCallKeys = {
  all: ['practice-call'] as const,
  list: ['practice-call', 'list'] as const,
  ready: ['practice-call', 'ready'] as const,
  detail: (id: string) => ['practice-call', 'detail', id] as const,
};

export function usePracticeCallApi(): PracticeCallApi {
  const api = useApi();
  return useMemo(() => practiceCallApi(api), [api]);
}

/** Every call, newest first. */
export function usePracticeCalls(): UseQueryResult<PracticeCallSummary[]> {
  const api = usePracticeCallApi();
  return useQuery({ queryKey: practiceCallKeys.list, queryFn: api.list });
}

export function usePracticeCallReady(): UseQueryResult<{ ready: boolean; reason: string | null }> {
  const api = usePracticeCallApi();
  return useQuery({ queryKey: practiceCallKeys.ready, queryFn: api.ready });
}

/** One call; polled while its review is being written. */
export function usePracticeCall(id: string): UseQueryResult<PracticeCallView> {
  const api = usePracticeCallApi();
  return useQuery({
    queryKey: practiceCallKeys.detail(id),
    queryFn: () => api.get(id),
    enabled: id.length > 0,
    refetchInterval: (query) => (query.state.data?.reviewPending ? 3000 : false),
  });
}

export function useStartPracticeCall() {
  const api = usePracticeCallApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { prepId?: string | null; title?: string }) => api.start(input),
    onSuccess: (view) => {
      queryClient.setQueryData(practiceCallKeys.detail(view.id), view);
      void queryClient.invalidateQueries({ queryKey: practiceCallKeys.list });
    },
  });
}

/** Writes what's missing in an ended call's review (ending it again). */
export function useWriteReview(id: string) {
  const api = usePracticeCallApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.end(id),
    onSuccess: (view) => queryClient.setQueryData(practiceCallKeys.detail(id), view),
  });
}

export function useAddToPrep(id: string) {
  const api = usePracticeCallApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (exchangeId: string) => api.addToPrep(id, exchangeId),
    onSuccess: (exchange) => {
      queryClient.setQueryData<PracticeCallView>(practiceCallKeys.detail(id), (old) =>
        old
          ? {
              ...old,
              exchanges: old.exchanges.map((e) => (e.id === exchange.id ? exchange : e)),
            }
          : old,
      );
      void queryClient.invalidateQueries({ queryKey: ['interview-preps'] });
    },
  });
}

export function useDeletePracticeCall() {
  const api = usePracticeCallApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.remove(id),
    onSuccess: (_v, id) => {
      queryClient.removeQueries({ queryKey: practiceCallKeys.detail(id) });
      void queryClient.invalidateQueries({ queryKey: practiceCallKeys.list });
    },
  });
}

// -- Starting a page listening ------------------------------------------------

const autoStart = new Set<string>();

/** The call page opened next for `id` starts listening at once. */
export function markCallAutoStart(id: string): void {
  autoStart.add(id);
}

/** Whether `id`'s page should start listening; it's asked once. */
export function takeCallAutoStart(id: string): boolean {
  return autoStart.delete(id);
}

let nextPrep: string | null = null;

/** The setup opened next starts with this prep chosen ("Practise on a call" on a prep). */
export function chooseCallPrep(prepId: string): void {
  nextPrep = prepId;
}

/** The prep the setup should start with; it's asked once. */
export function takeCallPrep(): string | null {
  const id = nextPrep;
  nextPrep = null;
  return id;
}
