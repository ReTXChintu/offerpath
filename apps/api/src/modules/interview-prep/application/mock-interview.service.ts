import {
  Inject,
  Injectable,
  Logger,
  Optional,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';

import {
  describeAIFailure,
  mockInterviewReportAgent,
  mockInterviewerAgent,
  type CodingProblemOutput,
  type MockInterviewContext,
  type MockReportOutput,
  type MockTranscriptTurn,
} from '@offerpath/ai';
import type { AppConfig } from '@offerpath/config';
import type { InterviewPrep, MockInterview, MockInterviewTurn, Prisma } from '@offerpath/database';

import { Problems } from '../../../common/http/problem-details.js';
import { APP_CONFIG } from '../../../infrastructure/config/config.module.js';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import { HubService } from '../../hub/application/hub.service.js';
import { AiFallbackService } from '../../settings/application/ai-fallback.service.js';
import { PushService } from '../../sync/application/push.service.js';
import {
  describeDelivery,
  mockOptionsSchema,
  summarizeDelivery,
  type AnswerDelivery,
  type DeliverySummary,
  type MockOptions,
} from '../domain/delivery.js';
import { pace, settle, stagesFor, type Stage } from '../domain/mock-pacing.js';

import { WeakAnswersService } from './weak-answers.service.js';

import {
  NoUserAiError,
  UserAiRouter,
  type UserAiSource,
} from '../../ai/application/user-ai.router.js';

export type MockStatus = MockInterview['status'];

export interface MockTurnView {
  id: string;
  order: number;
  speaker: 'INTERVIEWER' | 'CANDIDATE';
  stage: Stage;
  kind: string;
  text: string;
  code: string | null;
  codeLanguage: string | null;
  problem: CodingProblemOutput | null;
  language: {
    ok: boolean;
    corrections: { original: string; corrected: string; note: string }[];
  } | null;
  /** Once the interview is over; after each answer when the voice option asks for it. */
  assessment: { verdict: string; note: string } | null;
  /** Voice mode, candidate turns: numbers and labels the device measured. */
  delivery: AnswerDelivery | null;
  createdAt: string;
}

export type MockMode = 'TEXT' | 'VOICE';

export interface MockInterviewView {
  id: string;
  prepId: string;
  mode: MockMode;
  /** Voice mode's choices; null for a typed interview. */
  options: MockOptions | null;
  status: MockStatus;
  stage: Stage;
  stages: Stage[];
  awaitingReply: boolean;
  replying: boolean;
  aiSource: UserAiSource | null;
  turns: MockTurnView[];
  answered: number;
  report: MockReportOutput | null;
  /** Voice mode, once the report is written: how the candidate came across. */
  delivery: DeliverySummary | null;
  overallScore: number | null;
  error: string | null;
  startedAt: string;
  endedAt: string | null;
}

export interface MockInterviewSummary {
  id: string;
  mode: MockMode;
  status: MockStatus;
  stage: Stage;
  overallScore: number | null;
  verdict: MockReportOutput['verdict'] | null;
  answered: number;
  startedAt: string;
  endedAt: string | null;
}

export interface MockAnswerInput {
  text?: string;
  code?: string | null;
  codeLanguage?: string | null;
  /** Voice mode: the answer's delivery, measured on the device. Ignored for typed interviews. */
  delivery?: AnswerDelivery | null;
}

/** Every mock interview of a user, for the Practice hub's "Past practice". */
export interface MockInterviewListItem extends MockInterviewSummary {
  prepId: string;
  prepTitle: string;
}

/** A short-lived pass for the natural voice: a Realtime session that only reads aloud. */
export interface VoicePass {
  clientSecret: string;
  expiresAt: string;
  model: string;
  voice: string;
  url: string;
}

/** How long a natural-voice pass can be used to connect. */
const VOICE_PASS_SECONDS = 600;

/** The natural voice's whole job. */
export const READER_INSTRUCTIONS =
  "You are the voice of a job interviewer on a video call. Each request gives you the interviewer's next words. " +
  'Say exactly those words, word for word, in a calm, friendly, professional voice at a natural interview pace. ' +
  'Never add, leave out, answer, explain or change anything, and never speak on your own.';

type WithTurns = MockInterview & { turns: MockInterviewTurn[] };

const FORCED_GOODBYE =
  "We're at time, so let's stop here. Thank you, I enjoyed talking with you. " +
  'Your feedback will be ready in a moment: every question, what you said, and what you could do better.';

const VERDICT_LABEL: Record<MockReportOutput['verdict'], string> = {
  STRONG_HIRE: 'strong hire',
  HIRE: 'hire',
  LEAN_HIRE: 'lean hire',
  LEAN_NO_HIRE: 'lean no hire',
  NO_HIRE: 'no hire',
};

/**
 * Mock interviews for a prep (docs/mock-interview.md): an AI interviewer
 * that reads the CV, the job description and the technologies and talks to
 * the user turn by turn, cross-questions wrong answers and corrects their
 * English, then writes a report.
 *
 * Every reply runs while the user waits (AI on the desktop, else the OpenAI
 * fallback, `UserAiRouter`); an answer is saved before the AI runs, so a
 * failed reply is retried rather than retyped. The report is written in the
 * background and announced to the phone; one waiting for an offline desktop
 * starts when it comes back.
 */
@Injectable()
export class MockInterviewService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(MockInterviewService.name);
  private readonly replying = new Set<string>();
  private readonly reporting = new Set<string>();
  private unsubscribe: (() => void) | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: UserAiRouter,
    private readonly hub: HubService,
    private readonly push: PushService,
    private readonly fallback: AiFallbackService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    // A report's answers under 6 go to Learn's Review (docs/mock-interview.md).
    @Optional() private readonly weak?: WeakAnswersService,
  ) {}

  onApplicationBootstrap(): void {
    this.unsubscribe = this.hub.onDesktopPresence((userId, online) => {
      if (online) void this.resumeReports(userId);
    });
    // Reports a restart interrupted.
    void this.prisma.mockInterview
      .findMany({ where: { status: 'REPORTING' }, select: { id: true, userId: true } })
      .then((rows) => rows.forEach((r) => void this.writeReport(r.userId, r.id)))
      .catch(() => undefined);
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
  }

  // -- Starting and reading ---------------------------------------------------

  /**
   * The prep's interview in progress in this mode, or a new one; `restart`
   * abandons the old. A voice interview takes its options; the one in
   * progress gets the new options (they're the setup screen's choices).
   */
  async start(
    userId: string,
    prepId: string,
    restart = false,
    mode: MockMode = 'TEXT',
    options?: Partial<MockOptions>,
  ): Promise<MockInterviewView> {
    const prep = await this.prisma.interviewPrep.findFirst({ where: { id: prepId, userId } });
    if (!prep) throw Problems.notFound('Interview prep');
    const voiceOptions =
      mode === 'VOICE' ? (mockOptionsSchema.parse(options ?? {}) as Prisma.InputJsonObject) : null;

    const current = await this.prisma.mockInterview.findFirst({
      where: { prepId, userId, status: 'IN_PROGRESS', mode },
      orderBy: { startedAt: 'desc' },
    });
    if (current && !restart && voiceOptions) {
      await this.prisma.mockInterview.update({
        where: { id: current.id },
        data: { options: voiceOptions },
      });
    }
    if (current && !restart) return this.get(userId, current.id);
    if (current) {
      if (this.replying.has(current.id)) {
        throw Problems.conflict('The interviewer is still replying. Try again in a moment.');
      }
      await this.prisma.mockInterview.update({
        where: { id: current.id },
        data: { status: 'ABANDONED', endedAt: new Date() },
      });
    }

    const interview = await this.prisma.mockInterview.create({
      data: {
        userId,
        prepId,
        mode,
        ...(voiceOptions ? { options: voiceOptions } : {}),
        turns: {
          create: {
            order: 0,
            speaker: 'INTERVIEWER',
            stage: 'INTRO',
            kind: 'OPENING',
            text: opening(prep),
          },
        },
      },
    });
    this.changed(userId);
    return this.get(userId, interview.id);
  }

  async get(userId: string, id: string): Promise<MockInterviewView> {
    return this.toView(await this.load(userId, id));
  }

  /** Every mock interview of this user, newest first (the Practice hub's "Past practice"). */
  async list(userId: string, limit = 100): Promise<MockInterviewListItem[]> {
    const rows = await this.prisma.mockInterview.findMany({
      where: { userId },
      orderBy: { startedAt: 'desc' },
      take: limit,
      select: {
        id: true,
        prepId: true,
        mode: true,
        status: true,
        stage: true,
        overallScore: true,
        report: true,
        startedAt: true,
        endedAt: true,
        prep: { select: { company: true, role: true } },
        _count: { select: { turns: { where: { speaker: 'CANDIDATE' } } } },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      prepId: row.prepId,
      prepTitle: [row.prep.role, row.prep.company].filter(Boolean).join(' at ') || 'Interview prep',
      mode: modeOf(row.mode),
      status: row.status,
      stage: row.stage as Stage,
      overallScore: row.overallScore,
      verdict: (row.report as MockReportOutput | null)?.verdict ?? null,
      answered: row._count.turns,
      startedAt: row.startedAt.toISOString(),
      endedAt: row.endedAt?.toISOString() ?? null,
    }));
  }

  /** Newest first, for the prep page. */
  async summaries(prepIds: string[]): Promise<Map<string, MockInterviewSummary[]>> {
    const rows = await this.prisma.mockInterview.findMany({
      where: { prepId: { in: prepIds } },
      orderBy: { startedAt: 'desc' },
      select: {
        id: true,
        prepId: true,
        mode: true,
        status: true,
        stage: true,
        overallScore: true,
        report: true,
        startedAt: true,
        endedAt: true,
        _count: { select: { turns: { where: { speaker: 'CANDIDATE' } } } },
      },
    });
    const byPrep = new Map<string, MockInterviewSummary[]>();
    for (const row of rows) {
      const list = byPrep.get(row.prepId) ?? [];
      list.push({
        id: row.id,
        mode: modeOf(row.mode),
        status: row.status,
        stage: row.stage,
        overallScore: row.overallScore,
        verdict: (row.report as MockReportOutput | null)?.verdict ?? null,
        answered: row._count.turns,
        startedAt: row.startedAt.toISOString(),
        endedAt: row.endedAt?.toISOString() ?? null,
      });
      byPrep.set(row.prepId, list);
    }
    return byPrep;
  }

  async remove(userId: string, id: string): Promise<void> {
    if (this.replying.has(id)) {
      throw Problems.conflict('The interviewer is still replying. Try again in a moment.');
    }
    const { count } = await this.prisma.mockInterview.deleteMany({ where: { id, userId } });
    if (count === 0) throw Problems.notFound('Mock interview');
    this.changed(userId);
  }

  // -- The conversation -------------------------------------------------------

  /** Saves the answer, then has the interviewer reply. */
  async answer(userId: string, id: string, input: MockAnswerInput): Promise<MockInterviewView> {
    const interview = await this.load(userId, id);
    this.assertInProgress(interview);
    const last = interview.turns.at(-1);
    if (this.replying.has(id) || last?.speaker === 'CANDIDATE') {
      throw Problems.conflict(
        'The interviewer has not replied to your last answer yet. Retry the reply first.',
      );
    }
    await this.prisma.mockInterviewTurn.create({
      data: {
        interviewId: id,
        order: (last?.order ?? -1) + 1,
        speaker: 'CANDIDATE',
        stage: interview.stage,
        kind: 'ANSWER',
        text: input.text?.trim() ?? '',
        code: input.code?.trim() ? input.code : null,
        codeLanguage: input.code?.trim() ? input.codeLanguage?.trim() || null : null,
        ...(interview.mode === 'VOICE' && input.delivery
          ? { delivery: input.delivery as unknown as Prisma.InputJsonObject }
          : {}),
      },
    });
    return this.reply(userId, id);
  }

  /**
   * A pass for the natural voice (voice mode's option): an OpenAI Realtime
   * session, on the user's own key, that only reads the interviewer's words
   * aloud. The key stays on the server; the desktop or browser connects
   * with the short-lived secret.
   */
  async voicePass(userId: string, id: string): Promise<VoicePass> {
    const interview = await this.load(userId, id);
    if (interview.mode !== 'VOICE') {
      throw Problems.conflict('Only a voice interview has a voice.');
    }
    const openai = await this.fallback.providerFor(userId);
    if (!openai) {
      throw Problems.aiUnavailable(
        'The natural voice uses your OpenAI key. Add it in Settings → AI, or use your computer’s voice.',
      );
    }
    const model = this.config.env.OPENAI_VOICE_MODEL;
    const voice = this.config.env.OPENAI_VOICE;
    try {
      const secret = await openai.createRealtimeSecret({
        expiresInSeconds: VOICE_PASS_SECONDS,
        session: {
          type: 'realtime',
          model,
          instructions: READER_INSTRUCTIONS,
          output_modalities: ['audio'],
          audio: {
            // Nothing is listened to: the session only speaks.
            input: { turn_detection: null },
            output: { format: { type: 'audio/pcm', rate: 24_000 }, voice },
          },
        },
      });
      return {
        clientSecret: secret.value,
        expiresAt: new Date(secret.expiresAt * 1000).toISOString(),
        model,
        voice,
        url: `wss://api.openai.com/v1/realtime?model=${encodeURIComponent(model)}`,
      };
    } catch (error) {
      throw Problems.aiUnavailable(describeAIFailure(error, 500));
    }
  }

  /** The interviewer's reply to the last answer: after `answer`, or to retry one that failed. */
  async reply(userId: string, id: string): Promise<MockInterviewView> {
    if (this.replying.has(id)) {
      throw Problems.conflict('The interviewer is already replying.');
    }
    this.replying.add(id);
    try {
      const interview = await this.load(userId, id);
      this.assertInProgress(interview);
      const last = interview.turns.at(-1);
      if (!last || last.speaker !== 'CANDIDATE') {
        throw Problems.conflict('There is no answer waiting for a reply.');
      }
      const prep = await this.prisma.interviewPrep.findUniqueOrThrow({
        where: { id: interview.prepId },
      });
      const stage = interview.stage as Stage;
      const pacing = pace(
        interview.turns.map((t) => ({
          speaker: t.speaker as 'INTERVIEWER' | 'CANDIDATE',
          stage: t.stage as Stage,
          kind: t.kind,
        })),
        stage,
        prep.includeDsa,
        interview.mode === 'VOICE' ? optionsOf(interview.options).minutes : null,
      );

      let output;
      let source: UserAiSource;
      try {
        ({ result: output, source } = await this.ai.run(userId, (provider) =>
          mockInterviewerAgent.run(
            provider,
            {
              ...contextOf(prep, interview.mode === 'VOICE'),
              stage,
              directive: pacing.directive,
              transcript: interview.turns.map((t) => transcriptTurn(t, false)),
            },
            { userId },
          ),
        ));
      } catch (error) {
        const message =
          error instanceof NoUserAiError ? error.message : describeAIFailure(error).slice(0, 500);
        this.logger.warn(`Mock interview ${id}: reply failed: ${message}`);
        await this.prisma.mockInterview.update({ where: { id }, data: { error: message } });
        throw Problems.aiUnavailable(message);
      }

      const settled = settle(pacing, {
        kind: output.next.kind,
        stage: output.next.stage,
        hasProblem: output.next.problem !== null,
      });
      const problem = settled.kind === 'CODING' ? output.next.problem : null;

      await this.prisma.$transaction([
        this.prisma.mockInterviewTurn.update({
          where: { id: last.id },
          data: {
            language: {
              ok: output.language.ok && output.language.corrections.length === 0,
              corrections: output.language.corrections,
            } as Prisma.InputJsonObject,
            assessment: output.assessment as Prisma.InputJsonObject,
          },
        }),
        this.prisma.mockInterviewTurn.create({
          data: {
            interviewId: id,
            order: last.order + 1,
            speaker: 'INTERVIEWER',
            stage: settled.stage,
            kind: settled.kind,
            text: settled.forcedClose ? FORCED_GOODBYE : output.next.message,
            ...(problem ? { problem: problem as Prisma.InputJsonObject } : {}),
          },
        }),
        this.prisma.mockInterview.update({
          where: { id },
          data: {
            stage: settled.stage,
            aiSource: source,
            error: null,
            ...(settled.closing ? { status: 'REPORTING', endedAt: new Date() } : {}),
          },
        }),
      ]);

      if (settled.closing) void this.writeReport(userId, id);
      this.changed(userId);
    } finally {
      this.replying.delete(id);
    }
    return this.get(userId, id);
  }

  /** The user ends the interview: the report is written from what was said. */
  async finish(userId: string, id: string): Promise<MockInterviewView> {
    const interview = await this.load(userId, id);
    if (interview.status !== 'IN_PROGRESS') return this.toView(interview);
    if (this.replying.has(id)) {
      throw Problems.conflict('The interviewer is still replying. Try again in a moment.');
    }
    const answered = interview.turns.some((t) => t.speaker === 'CANDIDATE');
    await this.prisma.mockInterview.update({
      where: { id },
      data: { status: answered ? 'REPORTING' : 'ABANDONED', endedAt: new Date(), error: null },
    });
    if (answered) void this.writeReport(userId, id);
    this.changed(userId);
    return this.get(userId, id);
  }

  /** Writes a failed report again. */
  async retryReport(userId: string, id: string): Promise<MockInterviewView> {
    const interview = await this.load(userId, id);
    if (interview.status !== 'FAILED') return this.toView(interview);
    await this.prisma.mockInterview.update({
      where: { id },
      data: { status: 'REPORTING', error: null },
    });
    void this.writeReport(userId, id);
    return this.get(userId, id);
  }

  // -- The report ---------------------------------------------------------------

  /** Runs in the background; never throws. */
  async writeReport(userId: string, id: string): Promise<void> {
    if (this.reporting.has(id)) return;
    this.reporting.add(id);
    try {
      const interview = await this.prisma.mockInterview.findFirst({
        where: { id, userId },
        include: { turns: { orderBy: { order: 'asc' } }, prep: true },
      });
      if (!interview || interview.status !== 'REPORTING') return;

      const spoken = interview.mode === 'VOICE';
      const answered = spoken ? answersWithDelivery(interview.turns) : [];
      const delivery = spoken ? summarizeDelivery(answered.map((a) => a.delivery)) : null;

      const { result: report, source } = await this.ai.run(userId, (provider) =>
        mockInterviewReportAgent.run(
          provider,
          {
            ...contextOf(interview.prep, spoken),
            transcript: interview.turns.map((t) => transcriptTurn(t, true)),
            endedEarly: !interview.turns.some((t) => t.kind === 'CLOSING'),
            delivery: delivery ? describeDelivery(delivery, answered) : null,
          },
          { userId },
        ),
      );

      // Only questions that point at a real interviewer turn.
      const askedOrders = new Set(
        interview.turns.filter((t) => t.speaker === 'INTERVIEWER').map((t) => t.order),
      );
      const cleaned: MockReportOutput = {
        ...report,
        questions: report.questions.filter((q) => askedOrders.has(q.turnOrder)),
        communication: spoken ? (report.communication ?? null) : null,
      };

      await this.prisma.mockInterview.update({
        where: { id },
        data: {
          status: 'COMPLETED',
          report: cleaned as unknown as Prisma.InputJsonObject,
          ...(delivery ? { delivery: delivery as unknown as Prisma.InputJsonObject } : {}),
          overallScore: cleaned.overallScore,
          aiSource: source,
          error: null,
        },
      });
      this.logger.log(
        `Mock interview ${id} report ready (${cleaned.overallScore}/10 via ${source})`,
      );
      this.announce(userId, id, cleaned);
      // Answers under 6 become cards in Learn's Review queue (docs/learn.md).
      const who = interview.prep.company ?? interview.prep.role;
      await this.weak?.send(
        userId,
        cleaned.questions.map((q) => ({
          source: 'mock' as const,
          refId: `${id}:${q.turnOrder}`,
          topic: null,
          question: q.question,
          score: q.score,
          said: q.answerSummary,
          better: q.strongerAnswer,
          note: q.couldBeBetter,
          label: `From your mock${who ? ` · ${who}` : ''}`,
          prepId: interview.prepId,
          link: { kind: 'mock' as const, interviewId: id },
        })),
      );
    } catch (error) {
      const message =
        error instanceof NoUserAiError ? error.message : describeAIFailure(error).slice(0, 500);
      this.logger.warn(`Mock interview ${id}: report failed: ${message}`);
      await this.prisma.mockInterview
        .update({ where: { id }, data: { status: 'FAILED', error: message } })
        .catch(() => undefined);
      this.changed(userId);
    } finally {
      this.reporting.delete(id);
    }
  }

  /** The desktop just came online: write the reports that were waiting for it. */
  private async resumeReports(userId: string): Promise<void> {
    const waiting = await this.prisma.mockInterview.findMany({
      // FAILED with no score: the report never got written.
      where: { userId, status: 'FAILED', overallScore: null },
      select: { id: true },
    });
    for (const { id } of waiting) await this.retryReport(userId, id).catch(() => undefined);
  }

  private announce(userId: string, id: string, report: MockReportOutput): void {
    const payload = {
      id: `mock-${id}`,
      level: 'info',
      kind: 'MOCK_INTERVIEW_REPORT_READY',
      title: 'Your interview feedback is ready',
      body:
        `${report.overallScore}/10, ${VERDICT_LABEL[report.verdict]}. ` +
        'See every question, your answers and how to make them stronger.',
      linkPage: 'mock-interview',
      linkId: id,
      createdAt: new Date().toISOString(),
    };
    this.hub.pushToMobiles(userId, 'notification', payload);
    this.changed(userId);
    void this.push.sendToUser(userId, {
      title: payload.title,
      body: payload.body,
      data: { ...payload },
    });
  }

  // -- Helpers -------------------------------------------------------------------

  private changed(userId: string): void {
    this.hub.pushToMobiles(userId, 'changed', { collections: ['interview_preps'] });
  }

  private async load(userId: string, id: string): Promise<WithTurns> {
    const interview = await this.prisma.mockInterview.findFirst({
      where: { id, userId },
      include: { turns: { orderBy: { order: 'asc' } } },
    });
    if (!interview) throw Problems.notFound('Mock interview');
    return interview;
  }

  private assertInProgress(interview: MockInterview): void {
    if (interview.status !== 'IN_PROGRESS') {
      throw Problems.conflict('This interview is over. Start a new one to practise again.');
    }
  }

  private toView(interview: WithTurns): MockInterviewView {
    const over = interview.status === 'COMPLETED';
    const last = interview.turns.at(-1);
    const mode = modeOf(interview.mode);
    const options = mode === 'VOICE' ? optionsOf(interview.options) : null;
    // A real interviewer doesn't say how an answer went; voice mode's
    // "Feedback after each answer" asks for it.
    const reveal = over || options?.feedbackAfterEach === true;
    return {
      id: interview.id,
      prepId: interview.prepId,
      mode,
      options,
      status: interview.status,
      stage: interview.stage as Stage,
      stages: stagesFor(options?.minutes ?? null),
      awaitingReply: interview.status === 'IN_PROGRESS' && last?.speaker === 'CANDIDATE',
      replying: this.replying.has(interview.id),
      aiSource: (interview.aiSource as UserAiSource | null) ?? null,
      turns: interview.turns.map((t) => toTurnView(t, reveal)),
      answered: interview.turns.filter((t) => t.speaker === 'CANDIDATE').length,
      report: (interview.report as MockReportOutput | null) ?? null,
      delivery: (interview.delivery as DeliverySummary | null) ?? null,
      overallScore: interview.overallScore,
      error: interview.error,
      startedAt: interview.startedAt.toISOString(),
      endedAt: interview.endedAt?.toISOString() ?? null,
    };
  }
}

function modeOf(mode: string): MockMode {
  return mode === 'VOICE' ? 'VOICE' : 'TEXT';
}

function optionsOf(stored: unknown): MockOptions {
  const parsed = mockOptionsSchema.safeParse(stored ?? {});
  return parsed.success ? parsed.data : mockOptionsSchema.parse({});
}

/** Each candidate answer's delivery, with the interviewer turn it answered. */
function answersWithDelivery(
  turns: readonly MockInterviewTurn[],
): { turnOrder: number; delivery: AnswerDelivery }[] {
  const out: { turnOrder: number; delivery: AnswerDelivery }[] = [];
  let asked = -1;
  for (const t of turns) {
    if (t.speaker === 'INTERVIEWER') asked = t.order;
    else if (t.delivery)
      out.push({ turnOrder: asked, delivery: t.delivery as unknown as AnswerDelivery });
  }
  return out;
}

function contextOf(prep: InterviewPrep, spoken = false): MockInterviewContext {
  return {
    spoken,
    company: prep.company,
    role: prep.role,
    jobDescription: prep.jobDescription,
    technologies: prep.technologies,
    resume: prep.resumeText,
    includeDsa: prep.includeDsa,
  };
}

function transcriptTurn(t: MockInterviewTurn, withJudgement: boolean): MockTranscriptTurn {
  const assessment = t.assessment as { verdict: string; note: string } | null;
  const language = t.language as { corrections?: unknown[] } | null;
  return {
    order: t.order,
    speaker: t.speaker as 'INTERVIEWER' | 'CANDIDATE',
    stage: t.stage as Stage,
    kind: t.kind,
    text: t.text,
    code: t.code,
    codeLanguage: t.codeLanguage,
    problemTitle: (t.problem as { title?: string } | null)?.title ?? null,
    assessment: withJudgement ? assessment : null,
    languageCorrections: withJudgement ? (language?.corrections?.length ?? null) : null,
  };
}

function toTurnView(t: MockInterviewTurn, reveal: boolean): MockTurnView {
  return {
    id: t.id,
    order: t.order,
    speaker: t.speaker as 'INTERVIEWER' | 'CANDIDATE',
    stage: t.stage as Stage,
    kind: t.kind,
    text: t.text,
    code: t.code,
    codeLanguage: t.codeLanguage,
    problem: (t.problem as CodingProblemOutput | null) ?? null,
    language: (t.language as MockTurnView['language']) ?? null,
    // Hidden while the interview runs: a real interviewer doesn't say.
    assessment: reveal ? ((t.assessment as MockTurnView['assessment']) ?? null) : null,
    delivery: (t.delivery as unknown as AnswerDelivery | null) ?? null,
    createdAt: t.createdAt.toISOString(),
  };
}

/** The interviewer's first words: no AI needed, so the interview starts at once. */
function opening(prep: InterviewPrep): string {
  const role = prep.role ? `the ${prep.role} role` : 'this role';
  const where = prep.company ? ` at ${prep.company}` : '';
  const tech =
    prep.technologies.length > 0
      ? prep.technologies.slice(0, 3).join(', ')
      : 'the technical side of the role';
  const coding = prep.includeDsa ? 'a couple of algorithm problems' : 'some coding';
  return (
    `Hi, thanks for making the time today. I'll be interviewing you for ${role}${where}.\n\n` +
    `Here's the plan: we'll start with a bit about you, then go into ${tech}, then ${coding}, ` +
    `and we'll keep a few minutes at the end for your questions.\n\n` +
    `Let's begin. Could you give me a brief introduction about yourself?`
  );
}
