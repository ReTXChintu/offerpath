import { Injectable, Logger, Optional } from '@nestjs/common';
import {
  EXPLAIN_LOW_SCORE,
  describeAIFailure,
  learnAskAgent,
  learnCodeReviewAgent,
  learnExplainGraderAgent,
  learnTutorAgent,
  type AIProvider,
  type FailedCheck,
  type LearnAiRung,
  type LearnCodeReviewResult,
  type LearnExplainMode,
  type LearnExplainResult,
  type LearnStepContext,
  type LearnTutorResult,
} from '@offerpath/ai';
import type { HintKind } from '@offerpath/types';

import { Problems } from '../../../common/http/problem-details.js';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import {
  NoUserAiError,
  UserAiRouter,
  type UserAiSource,
} from '../../ai/application/user-ai.router.js';

import { PlaygroundsService } from './playgrounds.service.js';
import { ReviewQueueService } from './review-queue.service.js';

/** The daily cap on Learn's OpenAI calls when the user hasn't chosen one (plan section 5). */
export const DEFAULT_LEARN_AI_CAP = 40;
export const MAX_LEARN_AI_CAP = 500;

export interface LearnAiView {
  /** At most this many lesson-help calls a learning day on the OpenAI key. */
  cap: number;
  /** Calls on the OpenAI key so far today. */
  usedToday: number;
  /** Where a call would run now: desktop Claude, the OpenAI key, or nowhere. */
  source: UserAiSource | null;
}

export interface StepRef {
  pluginId: string;
  /** `lessonId/stepId`. */
  stepId: string;
  tz?: string | null;
}

export interface TutorRequest {
  kind: LearnAiRung;
  step: LearnStepContext;
  code?: string | null;
  failedCheck?: FailedCheck | null;
  priorHints?: { kind: HintKind; response: string }[];
}

export interface AskRequest {
  step: LearnStepContext;
  question: string;
  code?: string | null;
  failedChecks?: FailedCheck[];
  history?: { role: 'user' | 'assistant'; content: string }[];
}

export interface ReviewRequest {
  step: LearnStepContext;
  code: string;
  solution?: string | null;
}

export interface ExplainRequest {
  step: LearnStepContext;
  mode: LearnExplainMode;
  question: string;
  keyPoints: string[];
  answer: string;
  spoken: boolean;
}

type WithSource<T> = T & { source: UserAiSource };

/**
 * Offerpath AI inside Learn's lessons (docs/learn.md, plan section 5):
 * the help ladder, Ask about this lesson, review of passing code, and
 * explain-back grading. Every call goes through the `UserAiRouter` (desktop
 * Claude first, then the user's OpenAI key, with a daily cap on the key) and
 * every answer through the tutor policy's prose guard, in the agents.
 *
 * Nothing here writes a solution: that is the plugin's own file, behind the
 * escalation gate on the page.
 */
@Injectable()
export class LearnAiService {
  private readonly logger = new Logger(LearnAiService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly router: UserAiRouter,
    private readonly playgrounds: PlaygroundsService,
    @Optional() private readonly queue?: ReviewQueueService,
  ) {}

  async cap(userId: string): Promise<number> {
    const prefs = await this.prisma.userPreferences.findUnique({
      where: { userId },
      select: { learnAiDailyCap: true },
    });
    return prefs?.learnAiDailyCap ?? DEFAULT_LEARN_AI_CAP;
  }

  async view(userId: string, tz?: string | null): Promise<LearnAiView> {
    const [cap, usedToday, source] = await Promise.all([
      this.cap(userId),
      this.usedToday(userId, tz),
      this.router.canRun(userId),
    ]);
    return { cap, usedToday, source };
  }

  async setCap(userId: string, cap: number, tz?: string | null): Promise<LearnAiView> {
    await this.prisma.userPreferences.upsert({
      where: { userId },
      create: { userId, learnAiDailyCap: cap },
      update: { learnAiDailyCap: cap },
    });
    return this.view(userId, tz);
  }

  private dayWhere(userId: string, tz?: string | null) {
    const date = new Date(`${this.playgrounds.todayKey(tz)}T00:00:00.000Z`);
    return { userId_date: { userId, date } };
  }

  private async usedToday(userId: string, tz?: string | null): Promise<number> {
    const day = await this.prisma.studyDay.findUnique({
      where: this.dayWhere(userId, tz),
      select: { aiCalls: true },
    });
    return day?.aiCalls ?? 0;
  }

  /**
   * One Learn AI call through the router. On the OpenAI key it first checks
   * the daily cap, and counts the call once it has run.
   */
  private async run<T>(
    userId: string,
    tz: string | null | undefined,
    call: (provider: AIProvider) => Promise<T>,
  ): Promise<WithSource<T>> {
    try {
      const { result, source } = await this.router.run(userId, call, {
        beforeOpenAi: async () => {
          const [cap, used] = await Promise.all([this.cap(userId), this.usedToday(userId, tz)]);
          if (used >= cap) {
            throw Problems.tooManyRequests(
              `You've used today's ${cap} Learn AI calls on your OpenAI key. ` +
                'Open Offerpath on your laptop to keep going with Claude, or raise the limit in Settings → AI.',
            );
          }
        },
      });
      if (source === 'openai') {
        const where = this.dayWhere(userId, tz);
        await this.prisma.studyDay.upsert({
          where,
          create: { ...where.userId_date, aiCalls: 1 },
          update: { aiCalls: { increment: 1 } },
        });
      }
      return { ...result, source };
    } catch (error) {
      if (error instanceof NoUserAiError) throw Problems.aiUnavailable(error.message);
      if (error instanceof Error && 'getStatus' in error) throw error;
      this.logger.warn(`Learn AI failed for ${userId}: ${describeAIFailure(error)}`);
      throw Problems.aiUnavailable(describeAIFailure(error));
    }
  }

  /** A rung of the help ladder: Explain the red check, a hint, the approach. Never code. */
  async tutor(
    userId: string,
    ref: StepRef,
    input: TutorRequest,
  ): Promise<WithSource<LearnTutorResult>> {
    if (input.kind === 'EXPLAIN_ERROR' && !input.failedCheck) {
      throw Problems.badRequest('There is no red check to explain: every check passes.');
    }
    return this.run(userId, ref.tz, (provider) =>
      learnTutorAgent.run(
        provider,
        {
          kind: input.kind,
          step: input.step,
          code: input.code ?? null,
          failedCheck: input.failedCheck ?? null,
          priorHints: input.priorHints ?? [],
        },
        { userId },
      ),
    );
  }

  /** "Ask about this lesson": teaches, never writes the answer. */
  async ask(userId: string, ref: StepRef, input: AskRequest) {
    const passed = await this.passed(userId, ref);
    return this.run(userId, ref.tz, (provider) =>
      learnAskAgent.run(
        provider,
        {
          step: input.step,
          question: input.question,
          code: input.code ?? null,
          failedChecks: input.failedChecks ?? [],
          passed,
          history: input.history ?? [],
        },
        { userId },
      ),
    );
  }

  /** Line-by-line review of passing code, as `{quote, problem, better}`. Only after a pass. */
  async review(
    userId: string,
    ref: StepRef,
    input: ReviewRequest,
  ): Promise<WithSource<LearnCodeReviewResult>> {
    if (!(await this.passed(userId, ref))) {
      throw Problems.conflict('Pass the checks first; then Offerpath AI reviews your code.');
    }
    return this.run(userId, ref.tz, (provider) =>
      learnCodeReviewAgent.run(
        provider,
        { step: input.step, code: input.code, solution: input.solution ?? null },
        { userId },
      ),
    );
  }

  /**
   * Explain it back, or Practise saying it: graded with line-by-line
   * corrections and kept. A low explain-back sends the step to review.
   */
  async explain(
    userId: string,
    ref: StepRef,
    input: ExplainRequest,
  ): Promise<WithSource<LearnExplainResult> & { id: string; review: boolean }> {
    if (!input.answer.trim()) throw Problems.validation({ answer: ['Say or type your answer.'] });
    const graded = await this.run(userId, ref.tz, (provider) =>
      learnExplainGraderAgent.run(provider, input, { userId }),
    );
    const row = await this.prisma.explainBack.create({
      data: {
        userId,
        pluginId: ref.pluginId,
        stepId: ref.stepId,
        mode: input.mode,
        question: input.question,
        answer: input.answer,
        spoken: input.spoken,
        score: graded.score,
        grade: {
          covered: graded.covered,
          missed: graded.missed,
          corrections: graded.corrections.map((c) => ({ ...c })),
          feedback: graded.feedback,
          strongerAnswer: graded.strongerAnswer,
        },
      },
    });
    // The gaps go to the Review queue (docs/learn.md "The Review queue"): a low
    // explain-back puts the step there with what was missed; a weak "Practise
    // saying it" makes a card to say it again. Both texts are guarded already.
    let review = false;
    if (input.mode === 'explain-back' && graded.score < EXPLAIN_LOW_SCORE) {
      const [lessonId, stepId] = ref.stepId.split('/');
      review = await this.playgrounds.addReview(
        userId,
        ref.pluginId,
        ref.stepId,
        'EXPLAIN_LOW',
        undefined,
        {
          title: input.step.stepTitle,
          prompt: input.question,
          answer: graded.strongerAnswer,
          said: input.answer.slice(0, 600),
          note: graded.missed.length ? `You missed: ${graded.missed.join('; ')}.` : null,
          sourceLabel: `From explain it back · ${graded.score}/10`,
          link:
            lessonId && stepId ? { kind: 'step', pluginId: ref.pluginId, lessonId, stepId } : null,
        },
      );
    } else if (input.mode === 'say-it' && this.queue) {
      review = await this.queue.fromSayIt(
        userId,
        { pluginId: ref.pluginId, stepId: ref.stepId, title: input.step.stepTitle },
        input,
        graded,
      );
    }
    return { ...graded, id: row.id, review };
  }

  private async passed(userId: string, ref: StepRef): Promise<boolean> {
    const row = await this.prisma.stepProgress.findUnique({
      where: { userId_pluginId_stepId: { userId, pluginId: ref.pluginId, stepId: ref.stepId } },
      select: { status: true },
    });
    return row?.status === 'PASSED';
  }
}
