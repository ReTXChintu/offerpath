import { Inject, Injectable, Logger, Optional } from '@nestjs/common';

import {
  describeAIFailure,
  practiceCallGraderAgent,
  practiceCallStrongAnswerAgent,
  type PracticeCallGradeOutput,
} from '@offerpath/ai';
import type { AppConfig } from '@offerpath/config';
import {
  Prisma,
  type InterviewPrep,
  type PracticeCall,
  type PracticeCallExchange,
} from '@offerpath/database';

import { Problems } from '../../../common/http/problem-details.js';
import { APP_CONFIG } from '../../../infrastructure/config/config.module.js';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import { CvService } from '../../interview-prep/application/cv.service.js';
import { InterviewPrepService } from '../../interview-prep/application/interview-prep.service.js';
import { WeakAnswersService } from '../../interview-prep/application/weak-answers.service.js';
import { NoUserAiError, UserAiRouter } from '../../ai/application/user-ai.router.js';
import { AiFallbackService } from '../../settings/application/ai-fallback.service.js';
import {
  gradableDuringCall,
  isOnlyFiller,
  summarize,
  transcriptionModel,
  transcriptionSession,
  type CallSide,
  type CallSummary,
} from '../domain/practice-call-rules.js';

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
  /** What a strong answer covers (written for unanswered questions). */
  keyPoints?: string[];
}

export interface PracticeExchangeView {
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
  /** The prep question it was copied to, once added. */
  prepQuestionId: string | null;
  createdAt: string;
}

export interface PracticeCallView {
  id: string;
  prepId: string | null;
  title: string;
  status: PracticeCall['status'];
  startedAt: string;
  endedAt: string | null;
  exchanges: PracticeExchangeView[];
  summary: CallSummary;
  /** The review (grades, stronger answers) is being written right now. */
  reviewPending: boolean;
  /** The call ended and some grades or stronger answers are still missing. */
  reviewIncomplete: boolean;
}

export interface PracticeCallSummaryView {
  id: string;
  prepId: string | null;
  title: string;
  status: PracticeCall['status'];
  startedAt: string;
  endedAt: string | null;
  questions: number;
  answered: number;
  averageScore: number | null;
}

export interface TranscriptionPass {
  clientSecret: string;
  expiresAt: string;
  model: string;
  url: string;
}

export interface TranscriptionPasses {
  friend: TranscriptionPass;
  you: TranscriptionPass;
}

/** A graded (or saved) answer, and why it has no grade when it hasn't. */
export interface GradeResult {
  exchange: PracticeExchangeView;
  /** Set when grading failed (AI offline): it's graded in the review instead. */
  gradeError: string | null;
}

/** How long the desktop has to connect with a pass. */
const PASS_SECONDS = 600;

type Full = PracticeCall & { exchanges: PracticeCallExchange[]; prep: InterviewPrep | null };

/**
 * Practice call (docs/practice-call.md): a practice interview with a friend
 * over a WhatsApp or Teams call, heard by the desktop app on two channels.
 * This service mints the two transcription passes (the user's OpenAI key
 * never leaves the server), grades the user's own answers with interview
 * prep's grader through the UserAiRouter (desktop Claude first, then the
 * OpenAI key), and writes the after-call review.
 *
 * Never an answer before the user's own: during a call an exchange is graded
 * only when the user's answer is long enough, and a stronger answer for an
 * unanswered question is written only once the call has ended.
 */
@Injectable()
export class PracticeCallService {
  private readonly logger = new Logger(PracticeCallService.name);
  /** Calls whose review is being written, so two ends don't write it twice. */
  private readonly reviewing = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: UserAiRouter,
    private readonly fallback: AiFallbackService,
    private readonly cv: CvService,
    private readonly preps: InterviewPrepService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    // Answers under 6 go to Learn's Review, as in every way to practise.
    @Optional() private readonly weak?: WeakAnswersService,
  ) {}

  /** Transcription runs on the user's OpenAI key; grading on the desktop or that key. */
  async ready(userId: string): Promise<{ ready: boolean; reason: string | null }> {
    if (!this.fallback.available) {
      return { ready: false, reason: 'This server cannot store OpenAI keys yet.' };
    }
    if (!(await this.fallback.view(userId)).configured) {
      return {
        ready: false,
        reason:
          'Practice call writes down both sides with your OpenAI key. Add it in Settings → AI.',
      };
    }
    return { ready: true, reason: null };
  }

  // -- Calls -----------------------------------------------------------------

  async create(
    userId: string,
    input: { prepId?: string | null; title?: string | null },
  ): Promise<PracticeCallView> {
    const { ready, reason } = await this.ready(userId);
    if (!ready) throw Problems.validation({ openai: [reason ?? 'No OpenAI key.'] });
    let prep: InterviewPrep | null = null;
    if (input.prepId) {
      prep = await this.prisma.interviewPrep.findFirst({ where: { id: input.prepId, userId } });
      if (!prep) throw Problems.notFound('Interview prep');
    }
    const title =
      input.title?.trim() ||
      [prep?.role, prep?.company ? `at ${prep.company}` : null].filter(Boolean).join(' ') ||
      'Practice call';
    const call = await this.prisma.practiceCall.create({
      data: { userId, prepId: prep?.id ?? null, title: title.slice(0, 120) },
    });
    return this.get(userId, call.id);
  }

  async list(userId: string): Promise<PracticeCallSummaryView[]> {
    const calls = await this.prisma.practiceCall.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: { exchanges: { select: { answer: true, score: true, topic: true } } },
    });
    return calls.map((c) => {
      const s = summarize(c.exchanges);
      return {
        id: c.id,
        prepId: c.prepId,
        title: c.title,
        status: c.status,
        startedAt: c.startedAt.toISOString(),
        endedAt: c.endedAt?.toISOString() ?? null,
        questions: c.exchanges.length,
        answered: s.answered,
        averageScore: s.averageScore,
      };
    });
  }

  async get(userId: string, id: string): Promise<PracticeCallView> {
    return toView(await this.load(userId, id), this.reviewing.has(id));
  }

  async remove(userId: string, id: string): Promise<void> {
    const { count } = await this.prisma.practiceCall.deleteMany({ where: { id, userId } });
    if (count === 0) throw Problems.notFound('Practice call');
  }

  /**
   * Ends the call and writes the review in the background: grades answers
   * that were too short to grade during the call (or whose grading failed),
   * and writes a stronger answer for each question the user didn't answer.
   * Calling it again on an ended call retries what's still missing.
   */
  async end(userId: string, id: string): Promise<PracticeCallView> {
    const call = await this.load(userId, id);
    if (call.status === 'ACTIVE') {
      await this.prisma.practiceCall.update({
        where: { id },
        data: { status: 'ENDED', endedAt: new Date() },
      });
    }
    if (needsReview(call.exchanges) && !this.reviewing.has(id)) {
      this.reviewing.add(id);
      void this.writeReview(userId, id).finally(() => this.reviewing.delete(id));
    }
    return this.get(userId, id);
  }

  // -- Transcription ---------------------------------------------------------

  /** Two short-lived passes, one per side: the friend (system audio) and the user (the mic). */
  async transcription(userId: string, id: string): Promise<TranscriptionPasses> {
    const call = await this.load(userId, id);
    assertActive(call);
    const openai = await this.fallback.providerFor(userId);
    if (!openai) {
      throw Problems.aiUnavailable(
        'Practice call writes down both sides with your OpenAI key. Add it in Settings → AI.',
      );
    }
    const model = transcriptionModel(this.config.env.OPENAI_TRANSCRIBE_MODEL);
    const { prompt, keywords } = vocabulary(call);
    const mint = async (side: CallSide): Promise<TranscriptionPass> => {
      const secret = await openai.createRealtimeSecret({
        expiresInSeconds: PASS_SECONDS,
        session: transcriptionSession({ side, model, prompt, keywords }),
      });
      return {
        clientSecret: secret.value,
        expiresAt: new Date(secret.expiresAt * 1000).toISOString(),
        model,
        url: 'wss://api.openai.com/v1/realtime?intent=transcription',
      };
    };
    try {
      const [friend, you] = await Promise.all([mint('friend'), mint('you')]);
      return { friend, you };
    } catch (error) {
      throw Problems.aiUnavailable(describeAIFailure(error, 500));
    }
  }

  // -- Answers ---------------------------------------------------------------

  /**
   * A question the friend asked and the user's own answer. Saved, then
   * graded when the answer is long enough (`gradableDuringCall`); a short or
   * empty answer is only saved, and gets its grade or stronger answer in the
   * after-call review. With `exchangeId`, the user went on answering the same
   * question: the exchange is replaced and graded again.
   */
  async grade(
    userId: string,
    id: string,
    input: {
      question: string;
      answer: string;
      speechMs?: number | null;
      exchangeId?: string | null;
    },
  ): Promise<GradeResult> {
    const call = await this.load(userId, id);
    assertActive(call);
    const question = input.question.trim().slice(0, 2_000);
    const answer = isOnlyFiller(input.answer) ? '' : input.answer.trim().slice(0, 8_000);

    let exchange: PracticeCallExchange;
    const cleared = {
      question,
      answer,
      score: null,
      topic: null,
      corrections: Prisma.DbNull,
      feedback: Prisma.DbNull,
      improvedAnswer: null,
    };
    if (input.exchangeId) {
      const found = call.exchanges.find((e) => e.id === input.exchangeId);
      if (!found) throw Problems.notFound('Exchange');
      exchange = await this.prisma.practiceCallExchange.update({
        where: { id: found.id },
        data: cleared,
      });
    } else {
      exchange = await this.append(id, cleared);
    }

    if (!gradableDuringCall(answer, input.speechMs)) {
      return { exchange: toExchangeView(exchange), gradeError: null };
    }
    try {
      const graded = await this.gradeExchange(userId, call, exchange);
      return { exchange: toExchangeView(graded), gradeError: null };
    } catch (error) {
      return { exchange: toExchangeView(exchange), gradeError: aiMessage(error) };
    }
  }

  /**
   * Copies an exchange into the linked prep's practice questions, with the
   * user's answer and its grade, as if it had been practised there.
   */
  async addToPrep(userId: string, id: string, exchangeId: string): Promise<PracticeExchangeView> {
    const call = await this.load(userId, id);
    if (!call.prepId) {
      throw Problems.badRequest('This call isn’t linked to an interview prep.');
    }
    const exchange = call.exchanges.find((e) => e.id === exchangeId);
    if (!exchange) throw Problems.notFound('Exchange');
    if (exchange.prepQuestionId) return toExchangeView(exchange);
    const feedback = feedbackOf(exchange);
    const keyPoints = [
      ...(feedback?.keyPoints ?? []),
      ...(feedback?.covered ?? []),
      ...(feedback?.missed ?? []),
    ];
    const added = await this.preps.addQuestion(userId, call.prepId, {
      topic: exchange.topic ?? 'Practice call',
      question: exchange.question,
      keyPoints:
        keyPoints.length > 0 ? keyPoints : ['A clear, correct answer from your own experience'],
    });
    if (exchange.answer && exchange.score !== null) {
      // The prep's own answer storage, in the shape its grader writes.
      await this.prisma.interviewPrepQuestion.update({
        where: { id: added.id },
        data: {
          answer: exchange.answer,
          score: exchange.score,
          feedback: {
            mistakes: feedback?.mistakes ?? [],
            corrections: correctionsOf(exchange) as unknown as Prisma.InputJsonValue,
            improvedAnswer: exchange.improvedAnswer,
            covered: feedback?.covered ?? [],
            missed: feedback?.missed ?? [],
            feedback: feedback?.feedback ?? '',
          } as Prisma.InputJsonObject,
          answeredAt: exchange.updatedAt,
        },
      });
    }
    const saved = await this.prisma.practiceCallExchange.update({
      where: { id: exchange.id },
      data: { prepQuestionId: added.id },
    });
    return toExchangeView(saved);
  }

  // -- Internals ---------------------------------------------------------------

  private async append(
    callId: string,
    data: Omit<Prisma.PracticeCallExchangeUncheckedCreateInput, 'callId' | 'order'>,
  ): Promise<PracticeCallExchange> {
    // Two saves at once may pick the same order: the unique index makes the
    // second one retry with the next.
    for (let attempt = 0; ; attempt++) {
      const last = await this.prisma.practiceCallExchange.findFirst({
        where: { callId },
        orderBy: { order: 'desc' },
        select: { order: true },
      });
      try {
        return await this.prisma.practiceCallExchange.create({
          data: { ...data, callId, order: (last?.order ?? -1) + 1 },
        });
      } catch (error) {
        if (attempt >= 4 || (error as { code?: string }).code !== 'P2002') throw error;
      }
    }
  }

  private async context(userId: string, call: Full) {
    return {
      role: call.prep?.role ?? null,
      resume: call.prep?.resumeText ?? (await this.cv.fromProfile(userId)),
      jobDescription: call.prep?.jobDescription ?? null,
      technologies: call.prep?.technologies ?? [],
    };
  }

  private async gradeExchange(
    userId: string,
    call: Full,
    exchange: PracticeCallExchange,
  ): Promise<PracticeCallExchange> {
    const context = await this.context(userId, call);
    const { result } = await this.ai.run(userId, (provider) =>
      practiceCallGraderAgent.run(
        provider,
        { ...context, question: exchange.question, answer: exchange.answer },
        { userId },
      ),
    );
    const saved = await this.prisma.practiceCallExchange.update({
      where: { id: exchange.id },
      data: gradeData(result),
    });
    // Under 6: a card in Learn's Review queue (docs/learn.md); only after the
    // user's own answer, like everything else about a question here.
    const fb = (saved.feedback ?? {}) as { missed?: string[]; feedback?: string };
    await this.weak?.send(userId, [
      {
        source: 'practice',
        refId: `call:${saved.id}`,
        topic: saved.topic,
        question: saved.question,
        score: saved.score,
        said: saved.answer,
        better: saved.improvedAnswer,
        note: fb.missed?.length ? `You missed: ${fb.missed.join('; ')}.` : (fb.feedback ?? null),
        label: 'From a practice call',
        prepId: call.prepId,
        link: { kind: 'path', path: `/practice-call/${call.id}`, label: 'Open the call review' },
      },
    ]);
    return saved;
  }

  /** The after-call review: only ever for an ended call. */
  private async writeReview(userId: string, id: string): Promise<void> {
    const call = await this.load(userId, id);
    if (call.status !== 'ENDED') return;
    const context = await this.context(userId, call);
    for (const exchange of call.exchanges) {
      try {
        if (exchange.answer.trim().length > 0 && exchange.score === null) {
          await this.gradeExchange(userId, call, exchange);
        } else if (exchange.answer.trim().length === 0 && !exchange.improvedAnswer) {
          const { result } = await this.ai.run(userId, (provider) =>
            practiceCallStrongAnswerAgent.run(
              provider,
              { ...context, question: exchange.question },
              { userId },
            ),
          );
          await this.prisma.practiceCallExchange.update({
            where: { id: exchange.id },
            data: {
              topic: result.topic || null,
              improvedAnswer: result.improvedAnswer,
              feedback: {
                covered: [],
                missed: [],
                mistakes: [],
                feedback: null,
                keyPoints: result.keyPoints,
              } as Prisma.InputJsonObject,
            },
          });
        }
      } catch (error) {
        // AI offline: the review page offers "Write the rest" (end again).
        this.logger.warn(`practice call ${id}: review stopped: ${aiMessage(error)}`);
        return;
      }
    }
  }

  private async load(userId: string, id: string): Promise<Full> {
    const call = await this.prisma.practiceCall.findFirst({
      where: { id, userId },
      include: { exchanges: { orderBy: { order: 'asc' } }, prep: true },
    });
    if (!call) throw Problems.notFound('Practice call');
    return call;
  }
}

function assertActive(call: PracticeCall): void {
  if (call.status !== 'ACTIVE') {
    throw Problems.conflict('This call has ended. Start a new one to practise again.');
  }
}

function aiMessage(error: unknown): string {
  if (error instanceof NoUserAiError) return error.message;
  return describeAIFailure(error);
}

/** Whether an ended call still has answers to grade or stronger answers to write. */
export function needsReview(exchanges: readonly PracticeCallExchange[]): boolean {
  return exchanges.some((e) => (e.answer.trim().length > 0 ? e.score === null : !e.improvedAnswer));
}

function gradeData(grade: PracticeCallGradeOutput) {
  return {
    score: grade.score,
    topic: grade.topic || null,
    corrections: (grade.corrections ?? []) as unknown as Prisma.InputJsonValue,
    feedback: {
      covered: grade.covered,
      missed: grade.missed,
      mistakes: grade.mistakes ?? [],
      feedback: grade.feedback,
    } as Prisma.InputJsonObject,
    improvedAnswer: grade.improvedAnswer || null,
  };
}

/** Words to expect, so both sides' captions spell the technologies right. */
function vocabulary(call: Full): { prompt: string; keywords: string[] } {
  const technologies = call.prep?.technologies ?? [];
  const prompt = [
    'A job interview practice call between two people.',
    call.prep?.role ? `Role: ${call.prep.role}.` : '',
    technologies.length > 0 ? `Technologies: ${technologies.join(', ')}.` : '',
  ]
    .filter(Boolean)
    .join(' ')
    .slice(0, 400);
  const keywords = technologies
    .map((t) => t.replace(/[<>\r\n]/g, ' ').trim())
    .filter((t) => t.length > 0 && t.length <= 60);
  return { prompt, keywords };
}

function correctionsOf(e: PracticeCallExchange): Correction[] {
  if (!Array.isArray(e.corrections)) return [];
  return (e.corrections as unknown[]).filter(
    (c): c is Correction =>
      typeof c === 'object' &&
      c !== null &&
      typeof (c as Correction).quote === 'string' &&
      typeof (c as Correction).better === 'string',
  );
}

function feedbackOf(e: PracticeCallExchange): ExchangeFeedback | null {
  const f = e.feedback as Partial<ExchangeFeedback> | null;
  if (!f || typeof f !== 'object') return null;
  const strings = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  return {
    covered: strings(f.covered),
    missed: strings(f.missed),
    mistakes: strings(f.mistakes),
    feedback: typeof f.feedback === 'string' ? f.feedback : null,
    ...(f.keyPoints ? { keyPoints: strings(f.keyPoints) } : {}),
  };
}

export function toExchangeView(e: PracticeCallExchange): PracticeExchangeView {
  return {
    id: e.id,
    order: e.order,
    question: e.question,
    answer: e.answer,
    score: e.score,
    topic: e.topic,
    corrections: correctionsOf(e),
    feedback: feedbackOf(e),
    improvedAnswer: e.improvedAnswer,
    prepQuestionId: e.prepQuestionId,
    createdAt: e.createdAt.toISOString(),
  };
}

function toView(call: Full, reviewing: boolean): PracticeCallView {
  return {
    id: call.id,
    prepId: call.prepId,
    title: call.title,
    status: call.status,
    startedAt: call.startedAt.toISOString(),
    endedAt: call.endedAt?.toISOString() ?? null,
    exchanges: call.exchanges.map(toExchangeView),
    summary: summarize(call.exchanges),
    reviewPending: reviewing,
    reviewIncomplete: call.status === 'ENDED' && needsReview(call.exchanges),
  };
}
