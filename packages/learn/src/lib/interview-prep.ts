import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { useApi, type ApiRequest } from '../context';

import { ApiError } from './api';
import { todayKey, type ModelOption } from './plan';
import type { AnswerDelivery, DeliverySummary, MockOptions } from './voice-interview/types';

/**
 * Interview prep: the user adds a job description and/or technologies and
 * when the interview is; AI writes a plan and likely questions, then grades
 * practice answers. Claude on the user's laptop runs it when it is online;
 * otherwise the user's own OpenAI key (Settings → AI), when one is saved.
 */

export type PrepStatus = 'GENERATING' | 'READY' | 'FAILED';
export type PrepAiSource = 'desktop' | 'openai';
export type PrepQuestionKind =
  'TECHNICAL' | 'SYSTEM_DESIGN' | 'CODING' | 'DSA' | 'BEHAVIORAL' | 'COMPANY' | 'HR';

/** How much is known about the company beyond the posting (there is no web search). */
export type CompanyKnown = 'WELL_KNOWN' | 'SOME' | 'LITTLE';

/** A short brief on the company, each part under 100 words. */
export interface CompanyBrief {
  known: CompanyKnown;
  overview: string;
  productsAndClients: string;
  sizeAndStage: string;
  techAndWork: string;
  whyJoin: string;
  checkBefore: string;
  questionsToAsk: string[];
}

/** Where a prep's CV came from: a file, the synced Offerpath profile, or pasted text. */
export type ResumeSource = 'upload' | 'profile' | 'pasted';

/** A CV as it is sent with a prep. */
export interface PrepResumeInput {
  text: string;
  source: ResumeSource;
  fileName?: string | null;
}

/** A prep's CV as it comes back. */
export interface PrepResumeView {
  source: ResumeSource;
  fileName: string | null;
  chars: number;
  text: string;
}

export interface PrepFeedback {
  covered: string[];
  missed: string[];
  /** Wrong facts and contradictions in the answer, with the correct fact. */
  mistakes?: string[];
  /** Line by line: their words, what is wrong, what to say instead. */
  corrections?: { quote: string; problem: string; better: string }[];
  /** Their answer rewritten with every fix, about 45 seconds spoken. */
  improvedAnswer?: string | null;
  feedback: string;
}

export interface PrepQuestionView {
  id: string;
  order: number;
  /** The lesson whose practice section it is in; null for HR and the mixed round. */
  lessonId?: string | null;
  kind: PrepQuestionKind | string;
  topic: string;
  question: string;
  /** 1 (warm-up) to 5 (hard). */
  difficulty: number;
  /** What a strong answer covers; shown behind "Show the answer" until tried. Null from old servers. */
  keyPoints: string[] | null;
  answer: string | null;
  /** 0-10. */
  score: number | null;
  feedback: PrepFeedback | null;
  answeredAt: string | null;
}

export interface PrepFocusArea {
  topic: string;
  why: string;
  /** 1 = highest. */
  priority: number;
}

export interface PrepPlan {
  summary: string;
  focusAreas: PrepFocusArea[];
  /** One entry per day until the interview; the last is the day before. */
  schedule: { day: number; focus: string }[];
}

export type FitLevel = 'STRONG' | 'PARTIAL' | 'NONE' | 'UNKNOWN';

/** How the user fits the job, from its description and their CV; each part under 100 words. */
export interface PrepFit {
  skillsRequired: string;
  skillsMatched: string;
  skillsMissing: string;
  workOverlap: { level: FitLevel; text: string };
  domainOverlap: { level: FitLevel; text: string };
  areasToStudy: string;
}

/** One lesson of "Learn first", written when opened. */
export interface PrepLessonContent {
  summary: string;
  whyItMatters: string;
  keyIdeas: { title: string; explanation: string }[];
  example: { title: string; explanation: string; code: string; language: string };
  inTheInterview: string;
  yourAngle: string;
  pitfalls: string[];
  checkYourself: { question: string; answer: string }[];
  learnMore: string[];
}

/** "Learn first": one skill from the job, taught before the questions. */
export interface PrepLesson {
  id: string;
  order: number;
  topic: string;
  why: string;
  covers: string;
  /** NEW: the CV doesn't show it. REFRESH: it does. */
  familiarity: 'NEW' | 'REFRESH';
  status: 'PENDING' | 'WRITING' | 'READY' | 'FAILED';
  error: string | null;
  content: PrepLessonContent | null;
  learnedAt: string | null;
  /** Its practice section: null (none yet), WRITING, READY or FAILED. */
  questionsStatus?: 'WRITING' | 'READY' | 'FAILED' | null;
  questionsError?: string | null;
  /** Technologies in Learn this lesson is about, for "Read in depth". */
  technologies?: { id: string; name: string }[];
  /** The area it is grouped under ("Databases", "APIs"...); null for older lists. */
  area?: string | null;
}

/** Where a prep's job description came from; null when the user typed it. */
export type JdSource = 'application' | 'email';

export interface PrepView {
  id: string;
  company: string | null;
  role: string | null;
  jobDescription: string | null;
  technologies: string[];
  scheduledAt: string;
  status: PrepStatus;
  error: string | null;
  generatedBy: PrepAiSource | null;
  plan: PrepPlan | null;
  /** Null until written (just after the plan), or without a job description. */
  fit: PrepFit | null;
  /** Null until written, just after the plan. */
  companyBrief: CompanyBrief | null;
  /** "Learn first", in learning order; empty until listed (just after the plan). */
  lessons: PrepLesson[];
  jdSource: JdSource | null;
  /** The application whose interview this prep was made for, if any. */
  applicationId: string | null;
  questions: PrepQuestionView[];
  progress: { answered: number; total: number; averageScore: number | null };
  /** Whether DSA questions are in the prep and DSA problems in its mock interviews. */
  includeDsa: boolean;
  resume: PrepResumeView | null;
  /** Newest first. */
  mockInterviews: MockInterviewSummary[];
  createdAt: string;
}

export interface PrepInput {
  company?: string | null;
  role?: string | null;
  jobDescription?: string | null;
  technologies?: string[];
  /** ISO date-time with an offset. */
  scheduledAt: string;
  includeDsa?: boolean;
  resume?: PrepResumeInput | null;
}

/**
 * Changing the job description, technologies, DSA or the CV rewrites the
 * plan and questions (practice answers are lost); company, role and date
 * alone don't.
 */
export interface PrepUpdate {
  company?: string | null;
  role?: string | null;
  scheduledAt?: string;
  jobDescription?: string | null;
  technologies?: string[];
  includeDsa?: boolean;
  /** null removes the CV. */
  resume?: PrepResumeInput | null;
}

/** What `POST /interview-preps/cv/extract` answers. */
export interface CvExtractResult {
  text: string;
  fileName: string;
  chars: number;
}

// -- Mock interviews: the contract (docs/mock-interview.md) -------------------

export type MockStage = 'INTRO' | 'TECHNICAL' | 'CODING' | 'WRAP_UP';
export type MockStatus = 'IN_PROGRESS' | 'REPORTING' | 'COMPLETED' | 'FAILED' | 'ABANDONED';
export type MockTurnKind =
  'OPENING' | 'FOLLOW_UP' | 'CROSS_QUESTION' | 'NEW_QUESTION' | 'CODING' | 'CLOSING' | 'ANSWER';
export type MockVerdict = 'STRONG_HIRE' | 'HIRE' | 'LEAN_HIRE' | 'LEAN_NO_HIRE' | 'NO_HIRE';
export type MockAssessmentVerdict = 'STRONG' | 'CORRECT' | 'PARTIAL' | 'WRONG' | 'NO_ANSWER';
export type MockDimension =
  | 'SELF_PRESENTATION'
  | 'TECHNICAL_DEPTH'
  | 'PROBLEM_SOLVING'
  | 'CODING'
  | 'COMMUNICATION'
  | 'LANGUAGE';

export interface LanguageFix {
  original: string;
  corrected: string;
  note: string;
}

export interface CodingProblem {
  title: string;
  /** Markdown. */
  statement: string;
  examples: { input: string; output: string; explanation: string | null }[];
  constraints: string[];
}

export interface MockTurnView {
  id: string;
  /** 0-based, interviewer and candidate interleaved. */
  order: number;
  speaker: 'INTERVIEWER' | 'CANDIDATE';
  stage: MockStage;
  kind: MockTurnKind | string;
  /** What was said; markdown for the interviewer. */
  text: string;
  code: string | null;
  codeLanguage: string | null;
  /** Interviewer CODING turns. */
  problem: CodingProblem | null;
  /** Candidate turns, once the interviewer has replied. ok = nothing to fix. */
  language: { ok: boolean; corrections: LanguageFix[] } | null;
  /** Candidate turns, once the interview is COMPLETED (or after each answer when asked). */
  assessment: { verdict: MockAssessmentVerdict | string; note: string } | null;
  /** Voice mode, candidate turns: what the device measured (numbers and labels). */
  delivery?: AnswerDelivery | null;
  createdAt: string;
}

export type MockMode = 'TEXT' | 'VOICE';

export interface MockReportQuestion {
  /** The interviewer turn's `order`; the answer is the next candidate turn. */
  turnOrder: number;
  question: string;
  answerSummary: string;
  /** 0-10. */
  score: number;
  wentWell: string;
  couldBeBetter: string;
  strongerAnswer: string;
}

export interface MockReport {
  /** 0-10, one decimal. */
  overallScore: number;
  verdict: MockVerdict;
  summary: string;
  dimensions: { name: MockDimension | string; score: number; comment: string }[];
  questions: MockReportQuestion[];
  language: { score: number; patterns: string[]; note: string };
  strengths: string[];
  improvements: string[];
  nextSteps: string[];
  /** Voice interviews: how the candidate communicated (null for typed ones). */
  communication?: {
    clarity: string;
    structure: string;
    confidence: string;
    enthusiasm: string;
    note: string;
  } | null;
}

export interface MockInterviewView {
  id: string;
  prepId: string;
  /** TEXT (typed) or VOICE (spoken, with the camera's coaching); older views have none. */
  mode?: MockMode;
  /** Voice mode's choices. */
  options?: MockOptions | null;
  /** Voice mode, once the report is written. */
  delivery?: DeliverySummary | null;
  status: MockStatus;
  stage: MockStage;
  /** The order shown in the progress bar. */
  stages: MockStage[];
  /** The last turn is the candidate's: the interviewer is replying, or the reply failed. */
  awaitingReply: boolean;
  replying: boolean;
  aiSource: PrepAiSource | null;
  turns: MockTurnView[];
  /** Candidate turns so far. */
  answered: number;
  /** When COMPLETED. */
  report: MockReport | null;
  overallScore: number | null;
  /** Why the report or the last reply failed. */
  error: string | null;
  startedAt: string;
  endedAt: string | null;
}

export interface MockInterviewSummary {
  id: string;
  mode?: MockMode;
  status: MockStatus;
  stage: MockStage;
  overallScore: number | null;
  verdict: MockVerdict | null;
  answered: number;
  startedAt: string;
  endedAt: string | null;
}

/** At least one of text and code. */
export interface MockAnswerInput {
  text?: string;
  code?: string | null;
  codeLanguage?: string | null;
  /** Voice mode: the answer's delivery measures. */
  delivery?: AnswerDelivery | null;
}

/** Every mock interview, for the Practice hub's "Past practice". */
export interface MockInterviewListItem extends MockInterviewSummary {
  prepId: string;
  prepTitle: string;
}

/** What starting a mock interview takes. */
export interface StartMockInput {
  restart?: boolean;
  mode?: MockMode;
  options?: Partial<MockOptions>;
}

export interface FallbackKeyView {
  /** Whether a key is saved. The key itself never comes back. */
  configured: boolean;
  last4: string | null;
  modelFast: string;
  modelReasoning: string;
  /** False when the server has no ENCRYPTION_KEY, so it can't store a key. */
  available: boolean;
}

export interface FallbackKeyInput {
  /** Omit to keep the saved key and change only the models. */
  apiKey?: string;
  modelFast?: string | null;
  modelReasoning?: string | null;
}

export const prepKeys = {
  all: ['interview-preps'] as const,
  list: ['interview-preps', 'list'] as const,
  detail: (id: string) => ['interview-preps', 'detail', id] as const,
  ai: ['interview-preps', 'ai'] as const,
  profileCv: ['interview-preps', 'cv', 'profile'] as const,
  // Under interview-preps, so refreshing every prep refreshes these too.
  mock: (id: string) => ['interview-preps', 'mock', id] as const,
  fallback: ['settings', 'ai', 'fallback'] as const,
  fallbackModels: ['settings', 'ai', 'fallback', 'models'] as const,
};

/** How often a prep being written, or a mock interview's reply or report, is checked. */
export const PREP_POLL_MS = 4_000;

/** The CV files `cv/extract` reads, and how big they may be. */
export const CV_EXTENSIONS = ['.pdf', '.docx', '.txt', '.md'] as const;
export const CV_MAX_BYTES = 4 * 1024 * 1024;

const prepPath = (id: string) => `/interview-preps/${encodeURIComponent(id)}`;
const mockPath = (id: string) => `/mock-interviews/${encodeURIComponent(id)}`;

/**
 * How ready the user is for a prep's interview, 0-100: the share of its
 * questions answered, weighted by their average score (18 of 24 answered at
 * 9.6/10 is 72). Null while it has no questions.
 */
export function prepReadiness(prep: Pick<PrepView, 'progress'>): number | null {
  const { answered, total, averageScore } = prep.progress;
  if (total <= 0) return null;
  const share = Math.min(1, answered / total);
  const quality = averageScore === null ? 1 : Math.max(0, Math.min(10, averageScore)) / 10;
  return Math.round(share * quality * 100);
}

/** Preps whose interview is still ahead (or started within the last two hours), soonest first. */
export function upcomingPreps<T extends Pick<PrepView, 'scheduledAt'>>(
  preps: T[],
  now: Date = new Date(),
  limit = 3,
): T[] {
  const from = now.getTime() - 2 * 60 * 60 * 1000;
  return preps
    .filter((p) => new Date(p.scheduledAt).getTime() >= from)
    .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime())
    .slice(0, limit);
}

/** Every prep, soonest first. Polls while one is still being written. */
export function useInterviewPreps(options: { enabled?: boolean } = {}): UseQueryResult<PrepView[]> {
  const api = useApi();
  return useQuery({
    enabled: options.enabled ?? true,
    queryKey: prepKeys.list,
    queryFn: async () => (await api<{ preps: PrepView[] }>('/interview-preps')).preps,
    refetchInterval: (query) =>
      query.state.data?.some((p) => p.status === 'GENERATING') ? PREP_POLL_MS : false,
  });
}

/** When the user last asked for a prep's fit to be written, per prep. */
const fitAskedAt = new Map<string, number>();
/** How long a fit is waited for after the plan, or after asking. */
const FIT_WAIT_MS = 5 * 60_000;

/**
 * Whether the fit is still being written: the plan is ready, there is a job
 * description and no fit yet, and the prep (or the request to write the fit)
 * is recent.
 */
export function fitPending(prep: PrepView, now = Date.now()): boolean {
  if (prep.status !== 'READY' || !prep.jobDescription || prep.fit) return false;
  const since = Math.max(Date.parse(prep.createdAt), fitAskedAt.get(prep.id) ?? 0);
  return now - since < FIT_WAIT_MS;
}

/** When the user last asked for a prep's lessons to be listed, per prep. */
const lessonsAskedAt = new Map<string, number>();

/** Whether a lesson is being written, or the list of lessons is on its way. */
export function lessonsPending(prep: PrepView, now = Date.now()): boolean {
  const lessons = prep.lessons ?? [];
  if (lessons.some((l) => l.status === 'WRITING' || l.questionsStatus === 'WRITING')) return true;
  if (prep.status !== 'READY' || lessons.length > 0) return false;
  const since = Math.max(Date.parse(prep.createdAt), lessonsAskedAt.get(prep.id) ?? 0);
  return now - since < FIT_WAIT_MS * 3;
}

/** When the user last asked for a prep's basics to be written, per prep. */
const basicsAskedAt = new Map<string, number>();

/** Whether the company brief and the HR questions are still being written. */
export function basicsPending(prep: PrepView, now = Date.now()): boolean {
  if (prep.status !== 'READY' || prep.companyBrief) return false;
  const since = Math.max(Date.parse(prep.createdAt), basicsAskedAt.get(prep.id) ?? 0);
  return now - since < FIT_WAIT_MS * 2;
}

/** One prep. Polls every few seconds while it is GENERATING or its fit is being written. */
export function useInterviewPrep(id: string): UseQueryResult<PrepView> {
  const api = useApi();
  return useQuery({
    queryKey: prepKeys.detail(id),
    queryFn: () => api<PrepView>(prepPath(id)),
    enabled: id.length > 0,
    refetchInterval: (query) => {
      const prep = query.state.data;
      return prep &&
        (prep.status === 'GENERATING' ||
          fitPending(prep) ||
          basicsPending(prep) ||
          lessonsPending(prep))
        ? PREP_POLL_MS
        : false;
    },
  });
}

/** Where prep AI would run right now: the laptop, the OpenAI key, or nowhere (null). */
export function usePrepAiSource(): UseQueryResult<PrepAiSource | null> {
  const api = useApi();
  return useQuery({
    queryKey: prepKeys.ai,
    queryFn: async () =>
      (await api<{ source: PrepAiSource | null }>('/interview-preps/ai')).source ?? null,
    refetchInterval: 15_000,
  });
}

function useStorePrep() {
  const queryClient = useQueryClient();
  return (prep: PrepView) => {
    queryClient.setQueryData(prepKeys.detail(prep.id), prep);
    void queryClient.invalidateQueries({ queryKey: prepKeys.list });
    void queryClient.invalidateQueries({ queryKey: todayKey });
  };
}

export function useCreatePrep() {
  const api = useApi();
  const store = useStorePrep();
  return useMutation({
    mutationFn: (input: PrepInput) =>
      api<PrepView>('/interview-preps', { method: 'POST', body: input }),
    onSuccess: store,
  });
}

export function useUpdatePrep(id: string) {
  const api = useApi();
  const store = useStorePrep();
  return useMutation({
    mutationFn: (change: PrepUpdate) =>
      api<PrepView>(prepPath(id), { method: 'PATCH', body: change }),
    onSuccess: store,
  });
}

export function useRegeneratePrep(id: string) {
  const api = useApi();
  const store = useStorePrep();
  return useMutation({
    mutationFn: () => api<PrepView>(`${prepPath(id)}/regenerate`, { method: 'POST' }),
    onSuccess: store,
  });
}

/** Writes the fit again; the prep comes back at once and the fit follows. */
export function useRewriteFit(id: string) {
  const api = useApi();
  const store = useStorePrep();
  return useMutation({
    mutationFn: () => {
      fitAskedAt.set(id, Date.now());
      return api<PrepView>(`${prepPath(id)}/fit`, { method: 'POST' });
    },
    onSuccess: store,
  });
}

/** Writes the company brief and the HR questions again; they follow. */
export function useRewriteBasics(id: string) {
  const api = useApi();
  const store = useStorePrep();
  return useMutation({
    mutationFn: () => {
      basicsAskedAt.set(id, Date.now());
      return api<PrepView>(`${prepPath(id)}/basics`, { method: 'POST' });
    },
    onSuccess: store,
  });
}

/** Lists what to learn first again, from the job description. */
export function useRewriteLessons(id: string) {
  const api = useApi();
  const store = useStorePrep();
  return useMutation({
    mutationFn: () => {
      lessonsAskedAt.set(id, Date.now());
      return api<PrepView>(`${prepPath(id)}/lessons`, { method: 'POST' });
    },
    onSuccess: store,
  });
}

/** Starts writing one lesson; the page polls until it is READY. */
export function useWriteLesson(id: string) {
  const api = useApi();
  const store = useStorePrep();
  return useMutation({
    mutationFn: (lessonId: string) =>
      api<PrepView>(`${prepPath(id)}/lessons/${encodeURIComponent(lessonId)}/write`, {
        method: 'POST',
      }),
    onSuccess: store,
  });
}

/** Writes (more) practice questions for one lesson's section. */
export function useWriteLessonQuestions(id: string) {
  const api = useApi();
  const store = useStorePrep();
  return useMutation({
    mutationFn: ({ lessonId, count }: { lessonId: string; count?: number }) =>
      api<PrepView>(`${prepPath(id)}/lessons/${encodeURIComponent(lessonId)}/questions`, {
        method: 'POST',
        body: count ? { count } : {},
      }),
    onSuccess: store,
  });
}

/**
 * "Read in depth": the lesson's technology in Learn, added to the user's
 * technologies when needed; resolves to where to go.
 */
export function useReadInDepth(id: string) {
  const api = useApi();
  return useMutation({
    mutationFn: ({
      lessonId,
      technologyId,
      pluginId,
    }: {
      lessonId: string;
      technologyId?: string;
      pluginId?: string;
    }) =>
      api<ReadInDepthTarget>(
        `${prepPath(id)}/lessons/${encodeURIComponent(lessonId)}/read-in-depth`,
        {
          method: 'POST',
          body: technologyId ? { technologyId } : pluginId ? { pluginId } : {},
        },
      ),
  });
}

/** Where "Read in depth" goes: a Learn plugin lesson (docs/learn.md), or an old Learn technology. */
export type ReadInDepthTarget =
  | { pluginId: string; lessonId: string | null; name: string }
  | { technologyId: string; name: string };

export function useMarkLesson(id: string) {
  const api = useApi();
  const store = useStorePrep();
  return useMutation({
    mutationFn: ({ lessonId, learned }: { lessonId: string; learned: boolean }) =>
      api<PrepView>(`${prepPath(id)}/lessons/${encodeURIComponent(lessonId)}`, {
        method: 'PATCH',
        body: { learned },
      }),
    onSuccess: store,
  });
}

/** Whether a spoken answer can be written down here (an OpenAI key is saved). */
export function useSpeechAvailable(enabled: boolean): UseQueryResult<boolean> {
  const api = useApi();
  return useQuery({
    queryKey: ['interview-preps', 'speech'],
    queryFn: async () =>
      (await api<{ available: boolean }>('/interview-preps/speech')).available === true,
    enabled,
    staleTime: 5 * 60_000,
  });
}

/** A recorded answer to text, with the user's OpenAI key. */
export function useTranscribe() {
  const api = useApi();
  return useMutation({
    mutationFn: (input: { audioBase64: string; mimeType: string; context?: string | null }) =>
      api<{ text: string }>('/interview-preps/speech/transcribe', { method: 'POST', body: input }),
  });
}

export function useDeletePrep() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>(prepPath(id), { method: 'DELETE' }),
    onSuccess: (_void, id) => {
      queryClient.removeQueries({ queryKey: prepKeys.detail(id) });
      void queryClient.invalidateQueries({ queryKey: prepKeys.list });
      void queryClient.invalidateQueries({ queryKey: todayKey });
    },
  });
}

/**
 * A weak answer sent to Learn's Review queue (`WeakAnswersService`): its
 * card, and the plugin lesson that teaches the topic when one does.
 */
export interface SentToReview {
  cardId?: string;
  /** The lesson's name, or the card's title. */
  name: string;
  pluginId: string | null;
  stepId: string | null;
}

/**
 * Answer a practice question; AI grades it and the key points become
 * visible. An answer under 6 sends its topic's Learn lesson to Review
 * (`review`, empty when none matched or the score was 6 or more).
 */
export function useAnswerPrepQuestion(prepId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ questionId, answer }: { questionId: string; answer: string }) =>
      api<PrepQuestionView & { review?: SentToReview[] }>(
        `${prepPath(prepId)}/questions/${encodeURIComponent(questionId)}/answer`,
        { method: 'POST', body: { answer } },
      ),
    onSuccess: ({ review: _review, ...question }) => {
      queryClient.setQueryData<PrepView>(prepKeys.detail(prepId), (prep) =>
        prep
          ? {
              ...prep,
              questions: prep.questions.map((q) => (q.id === question.id ? question : q)),
            }
          : prep,
      );
      // The progress figures are the server's to work out.
      void queryClient.invalidateQueries({ queryKey: prepKeys.detail(prepId) });
      void queryClient.invalidateQueries({ queryKey: prepKeys.list });
    },
  });
}

// -- The CV -------------------------------------------------------------------

/** A file's bytes as base64 (no `data:` prefix), for `cv/extract`. */
export function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error('The file could not be read.'));
    reader.onload = () => {
      const url = typeof reader.result === 'string' ? reader.result : '';
      resolve(url.slice(url.indexOf(',') + 1));
    };
    reader.readAsDataURL(file);
  });
}

/** Reads the text out of a CV file (PDF, DOCX, TXT or MD, 4 MB at most). */
export function useExtractCv() {
  const api = useApi();
  return useMutation({
    mutationFn: async (file: File) =>
      api<CvExtractResult>('/interview-preps/cv/extract', {
        method: 'POST',
        body: { fileName: file.name, contentBase64: await fileToBase64(file) },
      }),
  });
}

/** A CV written from the user's synced Offerpath profile; null when there is none. */
export function useProfileCv(enabled = true): UseQueryResult<string | null> {
  const api = useApi();
  return useQuery({
    queryKey: prepKeys.profileCv,
    queryFn: async () =>
      (await api<{ text: string | null } | null>('/interview-preps/cv/profile'))?.text ?? null,
    enabled,
    staleTime: 60_000,
  });
}

// -- Mock interviews ------------------------------------------------------------

/** Puts a mock interview in the cache and refreshes the prep that lists it. */
function useStoreMock() {
  const queryClient = useQueryClient();
  return (view: MockInterviewView) => {
    queryClient.setQueryData(prepKeys.mock(view.id), view);
    void queryClient.invalidateQueries({ queryKey: prepKeys.detail(view.prepId) });
    void queryClient.invalidateQueries({ queryKey: prepKeys.list });
  };
}

/**
 * The prep's mock interview still in progress, or a new one; `restart`
 * abandons the one in progress first. The opening question is there at once.
 */
export function useStartMockInterview(prepId: string) {
  const api = useApi();
  const store = useStoreMock();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: StartMockInput = {}) =>
      api<MockInterviewView>(`${prepPath(prepId)}/mock-interviews`, {
        method: 'POST',
        body: {
          ...(input.restart ? { restart: true } : {}),
          ...(input.mode && input.mode !== 'TEXT' ? { mode: input.mode } : {}),
          ...(input.options ? { options: input.options } : {}),
        },
      }),
    onSuccess: (view) => {
      store(view);
      void queryClient.invalidateQueries({ queryKey: mockListKey });
    },
  });
}

const mockListKey = ['interview-preps', 'mock-list'] as const;

/** Every mock interview, newest first (the Practice hub's "Past practice"). */
export function useMockInterviews(): UseQueryResult<MockInterviewListItem[]> {
  const api = useApi();
  return useQuery({
    queryKey: mockListKey,
    queryFn: async () =>
      (await api<{ interviews: MockInterviewListItem[] }>('/mock-interviews')).interviews,
  });
}

/** A pass for voice mode's natural voice (the user's OpenAI key). */
export function mockVoicePass(api: ApiRequest, id: string) {
  return api<{
    clientSecret: string;
    expiresAt: string;
    model: string;
    voice: string;
    url: string;
  }>(`${mockPath(id)}/voice`, { method: 'POST' });
}

/**
 * One mock interview. Polls while the interviewer is replying in the
 * background or the report is being written, and refreshes its prep when
 * the status moves on (the prep lists its interviews' scores).
 */
export function useMockInterview(id: string): UseQueryResult<MockInterviewView> {
  const api = useApi();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: prepKeys.mock(id),
    queryFn: () => api<MockInterviewView>(mockPath(id)),
    enabled: id.length > 0,
    refetchInterval: (q) =>
      q.state.data?.status === 'REPORTING' || q.state.data?.replying ? PREP_POLL_MS : false,
  });
  const status = query.data?.status;
  const prepId = query.data?.prepId;
  const seen = useRef(status);
  useEffect(() => {
    if (seen.current !== undefined && status !== seen.current && prepId) {
      void queryClient.invalidateQueries({ queryKey: prepKeys.detail(prepId) });
      void queryClient.invalidateQueries({ queryKey: prepKeys.list });
    }
    seen.current = status;
  }, [status, prepId, queryClient]);
  return query;
}

/** Whether a failure was a 503: no AI could run it (an answer is still saved). */
export function isServiceUnavailable(error: unknown): boolean {
  return error instanceof ApiError && error.status === 503;
}

/**
 * A request that runs the interviewer. Its view replaces the cached one; on
 * a failure the interview is fetched again, because an answer is saved even
 * when no AI could reply (the page then offers a retry).
 */
function useMockTurn<TInput>(id: string, run: (input: TInput) => Promise<MockInterviewView>) {
  const queryClient = useQueryClient();
  const store = useStoreMock();
  return useMutation({
    mutationFn: run,
    onSuccess: store,
    onError: () => void queryClient.invalidateQueries({ queryKey: prepKeys.mock(id) }),
  });
}

/** Answer the interviewer; resolves with its next turn (5 to 60 seconds). */
export function useAnswerMockInterview(id: string) {
  const api = useApi();
  return useMockTurn(id, (input: MockAnswerInput) =>
    api<MockInterviewView>(`${mockPath(id)}/answer`, { method: 'POST', body: input }),
  );
}

/** Asks the interviewer again to reply to the last answer. */
export function useRetryMockReply(id: string) {
  const api = useApi();
  return useMockTurn(id, () => api<MockInterviewView>(`${mockPath(id)}/reply`, { method: 'POST' }));
}

/** Ends the interview now; the report is written in the background. */
export function useFinishMockInterview(id: string) {
  const api = useApi();
  return useMockTurn(id, () =>
    api<MockInterviewView>(`${mockPath(id)}/finish`, { method: 'POST' }),
  );
}

/** Writes a FAILED report again. */
export function useRetryMockReport(id: string) {
  const api = useApi();
  return useMockTurn(id, () =>
    api<MockInterviewView>(`${mockPath(id)}/report`, { method: 'POST' }),
  );
}

export function useDeleteMockInterview(prepId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>(mockPath(id), { method: 'DELETE' }),
    onSuccess: (_void, id) => {
      queryClient.removeQueries({ queryKey: prepKeys.mock(id) });
      void queryClient.invalidateQueries({ queryKey: prepKeys.detail(prepId) });
      void queryClient.invalidateQueries({ queryKey: prepKeys.list });
    },
  });
}

// -- Settings → AI: the OpenAI fallback key -----------------------------------

export function useFallbackKey(): UseQueryResult<FallbackKeyView> {
  const api = useApi();
  return useQuery({
    queryKey: prepKeys.fallback,
    queryFn: () => api<FallbackKeyView>('/settings/ai/fallback'),
  });
}

/** The models the saved key can use, straight from OpenAI. Only with a saved key. */
export function useFallbackModels(enabled: boolean): UseQueryResult<ModelOption[]> {
  const api = useApi();
  return useQuery({
    queryKey: prepKeys.fallbackModels,
    queryFn: async () =>
      (await api<{ models: ModelOption[] }>('/settings/ai/fallback/models')).models,
    enabled,
    staleTime: 5 * 60_000,
  });
}

function useStoreFallback() {
  const queryClient = useQueryClient();
  return (view: FallbackKeyView) => {
    queryClient.setQueryData(prepKeys.fallback, view);
    void queryClient.invalidateQueries({ queryKey: prepKeys.fallbackModels });
    void queryClient.invalidateQueries({ queryKey: prepKeys.ai });
  };
}

export function useSaveFallbackKey() {
  const api = useApi();
  const store = useStoreFallback();
  return useMutation({
    mutationFn: (input: FallbackKeyInput) =>
      api<FallbackKeyView>('/settings/ai/fallback', { method: 'PUT', body: input }),
    onSuccess: store,
  });
}

export function useRemoveFallbackKey() {
  const api = useApi();
  const store = useStoreFallback();
  return useMutation({
    mutationFn: () => api<FallbackKeyView>('/settings/ai/fallback', { method: 'DELETE' }),
    onSuccess: store,
  });
}
