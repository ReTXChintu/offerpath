import {
  Injectable,
  Logger,
  Optional,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';

import {
  describeAIFailure,
  interviewPrepAgent,
  jobFitAgent,
  prepAnswerGraderAgent,
  prepBasicsAgent,
  prepLessonAgent,
  prepTopicsAgent,
  topicQuestionsAgent,
  type CompanyBriefOutput,
  type PrepLessonOutput,
  type InterviewPrepOutput,
  type JobFitOutput,
  type PrepAnswerGradeOutput,
} from '@offerpath/ai';
import { Prisma, type InterviewPrepQuestion } from '@offerpath/database';

import { Problems } from '../../../common/http/problem-details.js';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import { CANCELLED_WAITING } from '../../desktop-waiting/domain/waiting.js';
import { HubService } from '../../hub/application/hub.service.js';
import { HuntViewsService } from '../../sync/application/hunt-views.service.js';
import { PushService } from '../../sync/application/push.service.js';
import { SyncService } from '../../sync/application/sync.service.js';
import { PlaygroundsService } from '../../playgrounds/application/playgrounds.service.js';
import { TechnologiesService } from '../../technologies/application/technologies.service.js';
import { planLessonMerge } from '../domain/lesson-merge.js';
import { matchTechnologies } from '../domain/lesson-technologies.js';

import { MockInterviewService, type MockInterviewSummary } from './mock-interview.service.js';
import { WeakAnswersService, type SentToReview } from './weak-answers.service.js';
import {
  NoUserAiError,
  UserAiRouter,
  type UserAiSource,
} from '../../ai/application/user-ai.router.js';

export interface PrepInput {
  company?: string | null;
  role?: string | null;
  jobDescription?: string | null;
  technologies?: string[];
  /** Data structures and algorithms questions and coding problems. */
  includeDsa?: boolean;
  /** The CV the user interviews with; null removes it. */
  resume?: PrepResumeInput | null;
  /** ISO date-time of the interview. */
  scheduledAt: string;
}

export type ResumeSource = 'upload' | 'profile' | 'pasted';

/** Where an automatic prep's job description came from. */
export type JdSource = 'application' | 'email';

export interface PrepResumeInput {
  text: string;
  source: ResumeSource;
  fileName?: string | null;
}

export interface PrepQuestionView {
  id: string;
  order: number;
  /** The lesson whose practice section it is in; null for HR and the mixed round. */
  lessonId: string | null;
  kind: string;
  topic: string;
  question: string;
  difficulty: number;
  /**
   * What a strong answer covers. Always sent; the apps keep it behind a tap
   * until the user has tried, or chooses to read it (studying without AI).
   */
  keyPoints: string[];
  answer: string | null;
  score: number | null;
  feedback: {
    covered: string[];
    missed: string[];
    mistakes?: string[];
    /** Line by line: their words, what is wrong, what to say instead. */
    corrections?: { quote: string; problem: string; better: string }[];
    /** Their answer with every fix, about 45 seconds spoken. */
    improvedAnswer?: string | null;
    feedback: string;
  } | null;
  answeredAt: string | null;
}

/** "Learn first": one skill from the job, taught before the questions. */
export interface PrepLessonView {
  id: string;
  order: number;
  topic: string;
  why: string;
  covers: string;
  familiarity: 'NEW' | 'REFRESH';
  status: 'PENDING' | 'WRITING' | 'READY' | 'FAILED';
  error: string | null;
  content: PrepLessonOutput | null;
  learnedAt: string | null;
  /** Its practice questions: null (none yet), WRITING, READY or FAILED. */
  questionsStatus: 'WRITING' | 'READY' | 'FAILED' | null;
  questionsError: string | null;
  /** Technologies in Learn this lesson is about ("Read in depth"); may be empty. */
  technologies: { id: string; name: string }[];
  /** The area it is grouped under ("Databases", "APIs"...); null for older lists. */
  area: string | null;
}

export interface PrepView {
  id: string;
  company: string | null;
  role: string | null;
  jobDescription: string | null;
  technologies: string[];
  includeDsa: boolean;
  resume: { source: ResumeSource; fileName: string | null; chars: number; text: string } | null;
  scheduledAt: string;
  status: 'GENERATING' | 'READY' | 'FAILED';
  error: string | null;
  generatedBy: UserAiSource | null;
  plan: Pick<InterviewPrepOutput, 'summary' | 'focusAreas' | 'schedule'> | null;
  /** How the user fits the job; null until written, or without a job description. */
  fit: JobFitOutput | null;
  /** A short brief on the company; null until written. */
  companyBrief: CompanyBriefOutput | null;
  /** "Learn first": the job's skills in learning order; empty until listed. */
  lessons: PrepLessonView[];
  /** "application" or "email" for a prep made for a recorded interview; null when typed. */
  jdSource: JdSource | null;
  /** The application whose interview this prep is for, if any. */
  applicationId: string | null;
  questions: PrepQuestionView[];
  /** Answered questions and their average score, 0-10. */
  progress: { answered: number; total: number; averageScore: number | null };
  /** Newest first. */
  mockInterviews: MockInterviewSummary[];
  createdAt: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Practice questions per lesson: written with it, and at most. */
const LESSON_QUESTIONS = 6;
const LESSON_QUESTIONS_MAX = 10;
/** A fit that could not be written is tried again after this long. */
const FIT_RETRY_MS = 60 * 60 * 1000;

const withLinks = {
  questions: { orderBy: { order: 'asc' } },
  links: { select: { applicationId: true } },
  lessons: { orderBy: { order: 'asc' } },
} satisfies Prisma.InterviewPrepInclude;
type PrepRow = Prisma.InterviewPrepGetPayload<{ include: typeof withLinks }>;

/**
 * Interview prep: the user adds a job description and/or technologies and
 * when the interview is; AI writes a plan and likely questions, then grades
 * practice answers.
 *
 * AI runs on the user's desktop (Claude) when it is online, otherwise on the
 * user's own OpenAI fallback key (`UserAiRouter`). Generation runs in the
 * background; when it's done the phone hears about it at once (a hub frame
 * if the app is open, a push otherwise). A prep that could not start because
 * no AI was reachable starts by itself when the desktop comes online.
 */
@Injectable()
export class InterviewPrepService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(InterviewPrepService.name);
  private readonly running = new Set<string>();
  private readonly fitRunning = new Set<string>();
  /** When a fit last failed, per prep, so a broken one isn't retried in a loop. */
  private readonly fitFailedAt = new Map<string, number>();
  private readonly basicsRunning = new Set<string>();
  private readonly basicsFailedAt = new Map<string, number>();
  private readonly topicsRunning = new Set<string>();
  private readonly topicsFailedAt = new Map<string, number>();
  private readonly lessonsRunning = new Set<string>();
  private readonly lessonQuestionsRunning = new Set<string>();
  private readonly lessonQuestionsFailedAt = new Map<string, number>();
  private unsubscribe: (() => void) | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: UserAiRouter,
    private readonly hub: HubService,
    private readonly push: PushService,
    private readonly mocks: MockInterviewService,
    private readonly hunt: HuntViewsService,
    private readonly sync: SyncService,
    private readonly technologies: TechnologiesService,
    // Learn's plugins: "Read in depth" opens a matching plugin lesson (docs/learn.md).
    @Optional() private readonly playgrounds?: PlaygroundsService,
    // Weak answers go to Learn's one Review queue (docs/learn.md).
    @Optional() private readonly weak?: WeakAnswersService,
  ) {}

  onApplicationBootstrap(): void {
    this.unsubscribe = this.hub.onDesktopPresence((userId, online) => {
      if (online) void this.resumeWaiting(userId).then(() => this.fillMissingFits(userId));
    });
    // Anything left GENERATING by a restart is picked up again.
    void this.prisma.interviewPrep
      .findMany({ where: { status: 'GENERATING' }, select: { id: true, userId: true } })
      .then((rows) => rows.forEach((r) => void this.generate(r.userId, r.id)))
      .catch(() => undefined);
    // A lesson's practice questions left WRITING by a restart are written again.
    void this.prisma.interviewPrepLesson
      .findMany({
        where: { questionsStatus: 'WRITING' },
        select: { id: true, prep: { select: { id: true, userId: true } } },
      })
      .then((rows) =>
        rows.forEach((r) => void this.writeLessonQuestions(r.prep.userId, r.prep.id, r.id)),
      )
      .catch(() => undefined);
    // Lessons left WRITING by a restart are written again.
    void this.prisma.interviewPrepLesson
      .findMany({
        where: { status: 'WRITING' },
        select: { id: true, prep: { select: { id: true, userId: true } } },
      })
      .then((rows) => rows.forEach((r) => void this.writeLesson(r.prep.userId, r.prep.id, r.id)))
      .catch(() => undefined);
    // Preps made before the fit, the basics, the lessons and their practice
    // sections existed, or whose writing failed, get them.
    void this.prisma.interviewPrep
      .findMany({
        where: {
          OR: [
            missingFit(),
            missingBasics(),
            missingTopics(),
            { lessons: { some: { status: 'READY', questionsStatus: null } } },
          ],
        },
        select: { userId: true },
        distinct: ['userId'],
      })
      .then((rows) => rows.forEach((r) => void this.fillMissingFits(r.userId)))
      .catch(() => undefined);
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
  }

  // -- Preps ----------------------------------------------------------------

  async create(
    userId: string,
    input: PrepInput,
    options: { jdSource?: JdSource } = {},
  ): Promise<PrepView> {
    const technologies = cleanTechnologies(input.technologies);
    const jobDescription = input.jobDescription?.trim() || null;
    assertSomethingToPrepare(jobDescription, technologies);
    const prep = await this.prisma.interviewPrep.create({
      data: {
        userId,
        company: input.company?.trim() || null,
        role: input.role?.trim() || null,
        jobDescription,
        technologies,
        includeDsa: input.includeDsa ?? false,
        ...resumeData(input.resume ?? null),
        scheduledAt: new Date(input.scheduledAt),
        jdSource: jobDescription ? (options.jdSource ?? null) : null,
      },
    });
    void this.generate(userId, prep.id);
    return this.get(userId, prep.id);
  }

  async list(userId: string): Promise<PrepView[]> {
    const preps = await this.prisma.interviewPrep.findMany({
      where: { userId },
      orderBy: { scheduledAt: 'asc' },
      include: withLinks,
    });
    const [mocks, catalogue] = await Promise.all([
      this.mocks.summaries(preps.map((p) => p.id)),
      this.catalogue(),
    ]);
    return preps.map((p) => toView(p, mocks.get(p.id) ?? [], catalogue));
  }

  async get(userId: string, id: string): Promise<PrepView> {
    const prep = await this.prisma.interviewPrep.findFirst({
      where: { id, userId },
      include: withLinks,
    });
    if (!prep) throw Problems.notFound('Interview prep');
    const [mocks, catalogue] = await Promise.all([
      this.mocks.summaries([prep.id]),
      this.catalogue(),
    ]);
    return toView(prep, mocks.get(prep.id) ?? [], catalogue);
  }

  /**
   * Company, role and date change in place. A new job description,
   * technologies, DSA choice or CV rewrites the plan and the questions.
   */
  async update(
    userId: string,
    id: string,
    input: Partial<PrepInput>,
    options: { jdSource?: JdSource } = {},
  ): Promise<PrepView> {
    const prep = await this.prisma.interviewPrep.findFirst({ where: { id, userId } });
    if (!prep) throw Problems.notFound('Interview prep');

    let jobDescription = prep.jobDescription;
    let technologies = prep.technologies;
    const content: Prisma.InterviewPrepUpdateInput = {};
    if (input.jobDescription !== undefined) {
      const next = input.jobDescription?.trim() || null;
      if (next !== prep.jobDescription) {
        content.jobDescription = jobDescription = next;
        content.lessons = { deleteMany: {} };
        // Typed by the user unless it came from an application or an email.
        content.jdSource = next ? (options.jdSource ?? null) : null;
        content.fit = Prisma.DbNull;
      }
    }
    if (input.technologies !== undefined) {
      const next = cleanTechnologies(input.technologies);
      if (next.join('\n') !== prep.technologies.join('\n')) {
        content.technologies = technologies = next;
        content.lessons = { deleteMany: {} };
      }
    }
    if (input.includeDsa !== undefined && input.includeDsa !== prep.includeDsa) {
      content.includeDsa = input.includeDsa;
    }
    if (input.resume !== undefined) {
      const resume = resumeData(input.resume);
      if (
        resume.resumeText !== prep.resumeText ||
        resume.resumeSource !== prep.resumeSource ||
        resume.resumeFileName !== prep.resumeFileName
      ) {
        Object.assign(content, resume);
      }
    }
    assertSomethingToPrepare(jobDescription, technologies);
    const rewrite = Object.keys(content).length > 0;

    await this.prisma.interviewPrep.update({
      where: { id },
      data: {
        ...content,
        ...(input.scheduledAt ? { scheduledAt: new Date(input.scheduledAt) } : {}),
        ...(input.company !== undefined ? { company: input.company?.trim() || null } : {}),
        ...(input.role !== undefined ? { role: input.role?.trim() || null } : {}),
        ...(rewrite ? { status: 'GENERATING' as const, error: null } : {}),
      },
    });
    if (rewrite) void this.generate(userId, id);
    return this.get(userId, id);
  }

  async remove(userId: string, id: string): Promise<void> {
    const { count } = await this.prisma.interviewPrep.deleteMany({ where: { id, userId } });
    if (count === 0) throw Problems.notFound('Interview prep');
  }

  /** Writes the plan and questions again (a failed or stale prep). */
  async regenerate(userId: string, id: string): Promise<PrepView> {
    await this.get(userId, id);
    await this.prisma.interviewPrep.update({
      where: { id },
      data: { status: 'GENERATING', error: null },
    });
    void this.generate(userId, id);
    return this.get(userId, id);
  }

  // -- Generation -------------------------------------------------------------

  /** Runs in the background; never throws. */
  async generate(userId: string, prepId: string): Promise<void> {
    if (this.running.has(prepId)) return;
    this.running.add(prepId);
    try {
      const prep = await this.prisma.interviewPrep.findFirst({ where: { id: prepId, userId } });
      if (!prep) return;
      const daysUntil = Math.max(0, Math.ceil((prep.scheduledAt.getTime() - Date.now()) / DAY_MS));
      const { result, source } = await this.ai.run(userId, (provider) =>
        interviewPrepAgent.run(
          provider,
          {
            company: prep.company,
            role: prep.role,
            jobDescription: prep.jobDescription,
            technologies: prep.technologies,
            resume: prep.resumeText,
            includeDsa: prep.includeDsa,
            daysUntil,
          },
          { userId },
        ),
      );

      await this.prisma.$transaction([
        // The lessons' practice sections stay; HR comes back with the basics.
        this.prisma.interviewPrepQuestion.deleteMany({ where: { prepId, lessonId: null } }),
        this.prisma.interviewPrepQuestion.createMany({
          data: result.questions.map((q, order) => ({
            prepId,
            order,
            kind: q.kind,
            topic: q.topic,
            question: q.question,
            keyPoints: q.keyPoints,
            difficulty: q.difficulty,
          })),
        }),
        this.prisma.interviewPrep.update({
          where: { id: prepId },
          data: {
            status: 'READY',
            error: null,
            generatedBy: source,
            plan: {
              summary: result.summary,
              focusAreas: result.focusAreas,
              schedule: result.schedule,
            } as Prisma.InputJsonObject,
          },
        }),
      ]);
      this.logger.log(`Prep ${prepId} ready (${result.questions.length} questions via ${source})`);
      this.announce(userId, prepId, prep.company, prep.role, result.questions.length);
      if (prep.jobDescription) await this.writeFit(userId, prepId);
      await this.writeBasics(userId, prepId);
      await this.writeTopics(userId, prepId);
    } catch (error) {
      const message =
        error instanceof NoUserAiError ? error.message : describeAIFailure(error).slice(0, 500);
      this.logger.warn(`Prep ${prepId} failed: ${message}`);
      await this.prisma.interviewPrep
        .update({ where: { id: prepId }, data: { status: 'FAILED', error: message } })
        .catch(() => undefined);
      this.hub.pushToMobiles(userId, 'changed', { collections: ['interview_preps'] });
    } finally {
      this.running.delete(prepId);
    }
  }

  /**
   * Writes how the user fits the job (from the job description and the CV)
   * and tells the phones. Runs in the background; never throws. A failure
   * leaves the fit empty, to be tried again later.
   */
  async writeFit(userId: string, prepId: string): Promise<void> {
    if (this.fitRunning.has(prepId)) return;
    this.fitRunning.add(prepId);
    try {
      const prep = await this.prisma.interviewPrep.findFirst({ where: { id: prepId, userId } });
      if (!prep?.jobDescription) return;
      const { result } = await this.ai.run(userId, (provider) =>
        jobFitAgent.run(
          provider,
          {
            company: prep.company,
            role: prep.role,
            jobDescription: prep.jobDescription!,
            resume: prep.resumeText,
          },
          { userId },
        ),
      );
      // The description may have changed while the fit was being written.
      const { count } = await this.prisma.interviewPrep.updateMany({
        where: { id: prepId, jobDescription: prep.jobDescription, resumeText: prep.resumeText },
        data: { fit: result as unknown as Prisma.InputJsonObject },
      });
      this.fitFailedAt.delete(prepId);
      if (count > 0)
        this.hub.pushToMobiles(userId, 'changed', { collections: ['interview_preps'] });
    } catch (error) {
      this.fitFailedAt.set(prepId, Date.now());
      const message =
        error instanceof NoUserAiError ? error.message : describeAIFailure(error).slice(0, 300);
      this.logger.warn(`Fit for prep ${prepId} not written: ${message}`);
    } finally {
      this.fitRunning.delete(prepId);
    }
  }

  /** Writes the fit again (the user asked); answers at once, the fit follows. */
  async rewriteFit(userId: string, id: string): Promise<PrepView> {
    const prep = await this.get(userId, id);
    if (!prep.jobDescription) {
      throw Problems.validation({ jobDescription: ['Add the job description first.'] });
    }
    this.fitFailedAt.delete(id);
    void this.writeFit(userId, id);
    return prep;
  }

  /**
   * Upcoming preps without a fit (with a job description) or without their
   * basics get them, one at a time.
   */
  async fillMissingFits(userId: string): Promise<void> {
    const recent = (failed: number | undefined) =>
      failed !== undefined && Date.now() - failed < FIT_RETRY_MS;
    const [fits, basics, topics] = await Promise.all([
      this.prisma.interviewPrep
        .findMany({ where: { userId, ...missingFit() }, select: { id: true } })
        .catch(() => []),
      this.prisma.interviewPrep
        .findMany({ where: { userId, ...missingBasics() }, select: { id: true } })
        .catch(() => []),
      this.prisma.interviewPrep
        .findMany({ where: { userId, ...missingTopics() }, select: { id: true } })
        .catch(() => []),
    ]);
    for (const { id } of fits) {
      if (!recent(this.fitFailedAt.get(id))) await this.writeFit(userId, id);
    }
    for (const { id } of basics) {
      if (!recent(this.basicsFailedAt.get(id))) await this.writeBasics(userId, id);
    }
    for (const { id } of topics) {
      if (!recent(this.topicsFailedAt.get(id))) await this.writeTopics(userId, id);
    }
    // Lessons written before practice sections existed get theirs.
    const unpractised = await this.prisma.interviewPrepLesson
      .findMany({
        where: {
          status: 'READY',
          questionsStatus: null,
          prep: { userId, scheduledAt: { gt: new Date(Date.now() - DAY_MS) } },
        },
        select: { id: true, prepId: true },
        orderBy: { order: 'asc' },
      })
      .catch(() => []);
    for (const { id, prepId } of unpractised) {
      if (!recent(this.lessonQuestionsFailedAt.get(id))) {
        await this.writeLessonQuestions(userId, prepId, id);
      }
    }
  }

  // -- Learn first ------------------------------------------------------------

  /**
   * Lists what to learn before the questions: every skill the job names, in
   * learning order, as lessons not yet written. Kept if already listed.
   * Never throws.
   */
  async writeTopics(userId: string, prepId: string, replace = false): Promise<void> {
    if (this.topicsRunning.has(prepId)) return;
    this.topicsRunning.add(prepId);
    try {
      const prep = await this.prisma.interviewPrep.findFirst({
        where: { id: prepId, userId },
        include: { _count: { select: { lessons: true } } },
      });
      if (!prep || prep.status !== 'READY') return;
      if (prep._count.lessons > 0 && !replace) return;
      const fit = prep.fit as JobFitOutput | null;
      const { result } = await this.ai.run(userId, (provider) =>
        prepTopicsAgent.run(
          provider,
          {
            company: prep.company,
            role: prep.role,
            jobDescription: prep.jobDescription,
            technologies: prep.technologies,
            resume: prep.resumeText,
            missing: fit?.skillsMissing ?? null,
          },
          { userId },
        ),
      );
      await this.applyTopics(prepId, result.topics);
      this.topicsFailedAt.delete(prepId);
      this.hub.pushToMobiles(userId, 'changed', { collections: ['interview_preps'] });
    } catch (error) {
      this.topicsFailedAt.set(prepId, Date.now());
      const message =
        error instanceof NoUserAiError ? error.message : describeAIFailure(error).slice(0, 300);
      this.logger.warn(`Lessons for prep ${prepId} not listed: ${message}`);
    } finally {
      this.topicsRunning.delete(prepId);
    }
  }

  /**
   * Puts a new list of lessons in place, keeping the user's progress: a
   * lesson that stays keeps its content, learned mark and questions; a
   * lesson split in parts passes its learned mark to each part and each
   * question (answered or not) to the part it is about (`planLessonMerge`).
   */
  private async applyTopics(
    prepId: string,
    topics: {
      topic: string;
      why: string;
      covers: string;
      familiarity: string;
      area?: string | null;
    }[],
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const old = await tx.interviewPrepLesson.findMany({
        where: { prepId },
        select: { id: true, topic: true, learnedAt: true },
      });
      const questions = await tx.interviewPrepQuestion.findMany({
        where: { prepId, lessonId: { not: null } },
        select: { id: true, lessonId: true, topic: true, question: true },
      });
      const plan = planLessonMerge(old, topics, questions);
      const created = new Map<string, string>();
      for (const c of plan.create) {
        const row = await tx.interviewPrepLesson.create({
          data: {
            prepId,
            order: c.order,
            topic: c.topic.topic,
            why: c.topic.why,
            covers: c.topic.covers,
            familiarity: c.topic.familiarity,
            area: c.topic.area ?? null,
            learnedAt: c.learnedAt,
          },
          select: { id: true },
        });
        created.set(c.key, row.id);
      }
      for (const m of plan.moves) {
        await tx.interviewPrepQuestion.update({
          where: { id: m.questionId },
          data: { lessonId: created.get(m.to)! },
        });
      }
      for (const k of plan.keep) {
        await tx.interviewPrepLesson.update({
          where: { id: k.oldId },
          data: {
            order: k.order,
            topic: k.topic.topic,
            why: k.topic.why,
            covers: k.topic.covers,
            familiarity: k.topic.familiarity,
            area: k.topic.area ?? null,
          },
        });
      }
      for (const l of plan.leftover) {
        await tx.interviewPrepLesson.update({ where: { id: l.oldId }, data: { order: l.order } });
      }
      // Lessons that gave their place (and questions) to others, last.
      if (plan.remove.length > 0) {
        await tx.interviewPrepLesson.deleteMany({ where: { id: { in: plan.remove } } });
      }
      // Parts that already hold questions moved from the old lesson count as started.
      for (const id of new Set(plan.moves.map((m) => created.get(m.to)!))) {
        await tx.interviewPrepLesson.update({ where: { id }, data: { questionsStatus: 'READY' } });
      }
    });
  }

  /** Lists the lessons again (the user asked); progress stays with them. */
  async rewriteTopics(userId: string, id: string): Promise<PrepView> {
    const prep = await this.get(userId, id);
    if (prep.status !== 'READY') {
      throw Problems.conflict('The prep is still being written. Try again once it is ready.');
    }
    this.topicsFailedAt.delete(id);
    void this.writeTopics(userId, id, true);
    return prep;
  }

  /** Starts writing one lesson; the prep comes back at once with it WRITING. */
  async startLesson(userId: string, prepId: string, lessonId: string): Promise<PrepView> {
    const lesson = await this.prisma.interviewPrepLesson.findFirst({
      where: { id: lessonId, prepId, prep: { userId } },
    });
    if (!lesson) throw Problems.notFound('Lesson');
    if (lesson.status !== 'WRITING') {
      await this.prisma.interviewPrepLesson.update({
        where: { id: lessonId },
        data: { status: 'WRITING', error: null },
      });
      void this.writeLesson(userId, prepId, lessonId);
    }
    return this.get(userId, prepId);
  }

  /** Writes one lesson. Never throws: a failure is kept on the lesson. */
  async writeLesson(userId: string, prepId: string, lessonId: string): Promise<void> {
    if (this.lessonsRunning.has(lessonId)) return;
    this.lessonsRunning.add(lessonId);
    try {
      const lesson = await this.prisma.interviewPrepLesson.findFirst({
        where: { id: lessonId, prepId, prep: { userId } },
        include: { prep: true },
      });
      if (!lesson) return;
      const { prep } = lesson;
      const { result } = await this.ai.run(userId, (provider) =>
        prepLessonAgent.run(
          provider,
          {
            topic: lesson.topic,
            why: lesson.why,
            covers: lesson.covers,
            familiarity: lesson.familiarity === 'REFRESH' ? 'REFRESH' : 'NEW',
            role: prep.role,
            company: prep.company,
            jobDescription: prep.jobDescription,
            resume: prep.resumeText,
          },
          { userId },
        ),
      );
      await this.prisma.interviewPrepLesson.update({
        where: { id: lessonId },
        data: {
          status: 'READY',
          error: null,
          content: result as unknown as Prisma.InputJsonObject,
        },
      });
      this.hub.pushToMobiles(userId, 'changed', { collections: ['interview_preps'] });
      // Its practice section follows, so learning leads straight into practice.
      await this.prisma.interviewPrepLesson.update({
        where: { id: lessonId },
        data: { questionsStatus: 'WRITING', questionsError: null },
      });
      void this.writeLessonQuestions(userId, prepId, lessonId);
    } catch (error) {
      const message =
        error instanceof NoUserAiError ? error.message : describeAIFailure(error).slice(0, 300);
      this.logger.warn(`Lesson ${lessonId} not written: ${message}`);
      await this.prisma.interviewPrepLesson
        .update({ where: { id: lessonId }, data: { status: 'FAILED', error: message } })
        .catch(() => undefined);
      this.hub.pushToMobiles(userId, 'changed', { collections: ['interview_preps'] });
    } finally {
      this.lessonsRunning.delete(lessonId);
    }
  }

  /** Starts writing (more) practice questions for one lesson's section. */
  async startLessonQuestions(
    userId: string,
    prepId: string,
    lessonId: string,
    count = LESSON_QUESTIONS,
  ): Promise<PrepView> {
    const lesson = await this.prisma.interviewPrepLesson.findFirst({
      where: { id: lessonId, prepId, prep: { userId } },
      include: { _count: { select: { questions: true } } },
    });
    if (!lesson) throw Problems.notFound('Lesson');
    if (lesson._count.questions >= LESSON_QUESTIONS_MAX) {
      throw Problems.conflict(`This section already has ${LESSON_QUESTIONS_MAX} questions.`);
    }
    if (lesson.questionsStatus !== 'WRITING') {
      await this.prisma.interviewPrepLesson.update({
        where: { id: lessonId },
        data: { questionsStatus: 'WRITING', questionsError: null },
      });
      this.lessonQuestionsFailedAt.delete(lessonId);
      void this.writeLessonQuestions(userId, prepId, lessonId, count);
    }
    return this.get(userId, prepId);
  }

  /**
   * Writes practice questions for one lesson's section, added to those it
   * has (at most ten in all), easy to hard. Never throws.
   */
  async writeLessonQuestions(
    userId: string,
    prepId: string,
    lessonId: string,
    count = LESSON_QUESTIONS,
  ): Promise<void> {
    if (this.lessonQuestionsRunning.has(lessonId)) return;
    this.lessonQuestionsRunning.add(lessonId);
    try {
      const lesson = await this.prisma.interviewPrepLesson.findFirst({
        where: { id: lessonId, prepId, prep: { userId } },
        include: { prep: true, questions: { select: { question: true } } },
      });
      if (!lesson) return;
      const wanted = Math.min(count, LESSON_QUESTIONS_MAX - lesson.questions.length);
      if (wanted <= 0) {
        await this.prisma.interviewPrepLesson.update({
          where: { id: lessonId },
          data: { questionsStatus: 'READY', questionsError: null },
        });
        return;
      }
      const content = lesson.content as PrepLessonOutput | null;
      const { prep } = lesson;
      const { result } = await this.ai.run(userId, (provider) =>
        topicQuestionsAgent.run(
          provider,
          {
            topic: lesson.topic,
            covers: lesson.covers,
            familiarity: lesson.familiarity === 'REFRESH' ? 'REFRESH' : 'NEW',
            keyIdeas: content?.keyIdeas.map((k) => k.title) ?? [],
            role: prep.role,
            jobDescription: prep.jobDescription,
            resume: prep.resumeText,
            existing: lesson.questions.map((q) => q.question),
            count: wanted,
          },
          { userId },
        ),
      );
      const last = await this.prisma.interviewPrepQuestion.findFirst({
        where: { prepId },
        orderBy: { order: 'desc' },
        select: { order: true },
      });
      const start = (last?.order ?? -1) + 1;
      await this.prisma.$transaction([
        this.prisma.interviewPrepQuestion.createMany({
          data: result.questions.slice(0, wanted).map((q, i) => ({
            prepId,
            lessonId,
            order: start + i,
            kind: q.kind,
            topic: q.topic,
            question: q.question,
            keyPoints: q.keyPoints,
            difficulty: q.difficulty,
          })),
        }),
        this.prisma.interviewPrepLesson.update({
          where: { id: lessonId },
          data: { questionsStatus: 'READY', questionsError: null },
        }),
      ]);
      this.lessonQuestionsFailedAt.delete(lessonId);
      this.hub.pushToMobiles(userId, 'changed', { collections: ['interview_preps'] });
    } catch (error) {
      this.lessonQuestionsFailedAt.set(lessonId, Date.now());
      const message =
        error instanceof NoUserAiError ? error.message : describeAIFailure(error).slice(0, 300);
      this.logger.warn(`Questions for lesson ${lessonId} not written: ${message}`);
      await this.prisma.interviewPrepLesson
        .update({
          where: { id: lessonId },
          data: { questionsStatus: 'FAILED', questionsError: message },
        })
        .catch(() => undefined);
      this.hub.pushToMobiles(userId, 'changed', { collections: ['interview_preps'] });
    } finally {
      this.lessonQuestionsRunning.delete(lessonId);
    }
  }

  /** Learn's technologies, for matching lessons to them. */
  private catalogue(): Promise<{ id: string; name: string; slug: string }[]> {
    return this.prisma.technology
      .findMany({ select: { id: true, name: true, slug: true } })
      .catch(() => []);
  }

  /**
   * "Read in depth": a Learn plugin lesson that teaches the topic hands-on
   * (docs/learn.md), or else the technology in Learn a lesson is about, added to the
   * user's technologies if it isn't yet. A lesson that matches none (say
   * "Automated testing") becomes a technology of its own, which Learn then
   * fills with concepts. Returns where to go.
   */
  async readInDepth(
    userId: string,
    prepId: string,
    lessonId: string,
    technologyId?: string,
    pluginId?: string,
  ): Promise<ReadInDepthTarget> {
    const lesson = await this.prisma.interviewPrepLesson.findFirst({
      where: { id: lessonId, prepId, prep: { userId } },
      select: { topic: true },
    });
    if (!lesson) throw Problems.notFound('Lesson');
    // A Learn plugin that teaches it hands-on comes first (installed if needed).
    if (!technologyId && this.playgrounds) {
      const target = this.playgrounds.lessonFor(lesson.topic, pluginId);
      if (target) {
        await this.playgrounds.ensureInstalled(userId, target.pluginId);
        return target;
      }
    }
    const matched = matchTechnologies(lesson.topic, await this.catalogue());
    const chosen = technologyId ? matched.find((t) => t.id === technologyId) : matched[0];
    if (technologyId && !chosen) throw Problems.notFound('Technology');

    const mine = chosen
      ? await this.prisma.userTechnology.findFirst({
          where: { userId, technologyId: chosen.id },
          select: { status: true },
        })
      : null;
    if (chosen && mine?.status === 'ACTIVE') return { technologyId: chosen.id, name: chosen.name };
    const added = await this.technologies.add(userId, {
      ...(chosen ? { technologyId: chosen.id } : { name: lesson.topic.slice(0, 60) }),
      priority: 'HIGH',
      targetProficiency: 'WORKING',
      interviewImportance: 5,
      frequency: 'FREQUENT',
      existingKnowledge: null,
    });
    return { technologyId: added.technologyId, name: added.technology?.name ?? lesson.topic };
  }

  /** Marks a lesson learned, or not. */
  async markLesson(
    userId: string,
    prepId: string,
    lessonId: string,
    learned: boolean,
  ): Promise<PrepView> {
    const { count } = await this.prisma.interviewPrepLesson.updateMany({
      where: { id: lessonId, prepId, prep: { userId } },
      data: { learnedAt: learned ? new Date() : null },
    });
    if (count === 0) throw Problems.notFound('Lesson');
    return this.get(userId, prepId);
  }

  /**
   * Writes the basics: a brief on the company, and the introduction,
   * project and HR questions, from the job, the CV and the user's saved
   * answers. They replace earlier basics; the other questions stay. Never
   * throws.
   */
  async writeBasics(userId: string, prepId: string): Promise<void> {
    if (this.basicsRunning.has(prepId)) return;
    this.basicsRunning.add(prepId);
    try {
      const prep = await this.prisma.interviewPrep.findFirst({
        where: { id: prepId, userId },
        include: { links: { select: { applicationId: true } } },
      });
      if (!prep || prep.status !== 'READY') return;
      const [posting, savedAnswers] = await Promise.all([
        this.posting(userId, prep.links[0]?.applicationId ?? null),
        this.savedAnswers(userId),
      ]);
      const { result } = await this.ai.run(userId, (provider) =>
        prepBasicsAgent.run(
          provider,
          {
            company: prep.company,
            role: prep.role,
            jobDescription: prep.jobDescription,
            resume: prep.resumeText,
            posting,
            savedAnswers,
          },
          { userId },
        ),
      );
      const last = await this.prisma.interviewPrepQuestion.findFirst({
        where: { prepId, kind: { not: 'HR' } },
        orderBy: { order: 'desc' },
        select: { order: true },
      });
      const start = (last?.order ?? -1) + 1;
      await this.prisma.$transaction([
        this.prisma.interviewPrepQuestion.deleteMany({ where: { prepId, kind: 'HR' } }),
        this.prisma.interviewPrepQuestion.createMany({
          data: result.questions.map((q, i) => ({
            prepId,
            order: start + i,
            kind: 'HR' as const,
            topic: q.topic,
            question: q.question,
            keyPoints: q.keyPoints,
            difficulty: q.difficulty,
          })),
        }),
        this.prisma.interviewPrep.update({
          where: { id: prepId },
          data: { companyBrief: result.company as unknown as Prisma.InputJsonObject },
        }),
      ]);
      this.basicsFailedAt.delete(prepId);
      this.hub.pushToMobiles(userId, 'changed', { collections: ['interview_preps'] });
    } catch (error) {
      this.basicsFailedAt.set(prepId, Date.now());
      const message =
        error instanceof NoUserAiError ? error.message : describeAIFailure(error).slice(0, 300);
      this.logger.warn(`Basics for prep ${prepId} not written: ${message}`);
    } finally {
      this.basicsRunning.delete(prepId);
    }
  }

  /** Writes the basics again (the user asked); answers at once, they follow. */
  async rewriteBasics(userId: string, id: string): Promise<PrepView> {
    const prep = await this.get(userId, id);
    if (prep.status !== 'READY') {
      throw Problems.conflict('The prep is still being written. Try again once it is ready.');
    }
    this.basicsFailedAt.delete(id);
    void this.writeBasics(userId, id);
    return prep;
  }

  /** The posting's address and place, when the prep is for an application's interview. */
  private async posting(
    userId: string,
    applicationId: string | null,
  ): Promise<{ url: string | null; location: string | null } | null> {
    if (!applicationId) return null;
    try {
      const { job } = await this.hunt.application(userId, applicationId);
      const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
      return { url: str(job.url), location: str(job.location) };
    } catch {
      return null;
    }
  }

  /**
   * The user's own saved answers to application questions (notice period,
   * salary, preferences), as facts for the HR questions. Long instructions
   * for the apply runs (which resume to upload) are left out.
   */
  private async savedAnswers(userId: string): Promise<{ question: string; answer: string }[]> {
    const docs = await this.sync.fetchAll(userId, 'application_answers').catch(() => []);
    return docs
      .map((d) => ({
        question: typeof d.question === 'string' ? d.question.trim() : '',
        answer: typeof d.answer === 'string' ? d.answer.trim() : '',
      }))
      .filter(
        (a) =>
          a.question &&
          a.answer &&
          a.answer.length <= 500 &&
          !/\b(upload|resume file|cv file|attach)/i.test(`${a.question} ${a.answer}`),
      )
      .slice(0, 30);
  }

  /** The desktop just came online: start what was waiting for it. */
  private async resumeWaiting(userId: string): Promise<void> {
    const waiting = await this.prisma.interviewPrep.findMany({
      where: {
        userId,
        status: 'FAILED',
        questions: { none: {} },
        scheduledAt: { gt: new Date() },
        // Not one the user cancelled on the web ("Waiting for your desktop").
        OR: [{ error: null }, { error: { not: CANCELLED_WAITING } }],
      },
      select: { id: true },
    });
    for (const { id } of waiting) await this.regenerate(userId, id).catch(() => undefined);
  }

  /** The phone hears at once: a hub frame if the app is open, a push otherwise. */
  private announce(
    userId: string,
    prepId: string,
    company: string | null,
    role: string | null,
    count: number,
  ): void {
    const what =
      [role, company ? `at ${company}` : null].filter(Boolean).join(' ') || 'your interview';
    const payload = {
      id: `prep-${prepId}`,
      level: 'info',
      kind: 'INTERVIEW_PREP_READY',
      title: 'Interview prep is ready',
      body: `${count} questions for ${what}. Practise them on your phone or laptop.`,
      linkPage: 'interview-prep',
      linkId: prepId,
      createdAt: new Date().toISOString(),
    };
    this.hub.pushToMobiles(userId, 'notification', payload);
    this.hub.pushToMobiles(userId, 'changed', { collections: ['interview_preps'] });
    void this.push.sendToUser(userId, {
      title: payload.title,
      body: payload.body,
      data: { ...payload },
    });
  }

  /**
   * Adds one practice question to a ready prep, after the others (the user
   * asked the assistant for it). Kept until the prep is written again.
   */
  async addQuestion(
    userId: string,
    prepId: string,
    input: { topic: string; question: string; keyPoints: string[] },
  ): Promise<PrepQuestionView> {
    const prep = await this.prisma.interviewPrep.findFirst({
      where: { id: prepId, userId },
      select: { status: true, _count: { select: { questions: true } } },
    });
    if (!prep) throw Problems.notFound('Interview prep');
    if (prep.status !== 'READY') {
      throw Problems.conflict('The prep is still being written. Try again once it is ready.');
    }
    const keyPoints = input.keyPoints
      .map((p) => p.trim())
      .filter(Boolean)
      .slice(0, 7);
    const question = input.question.trim().slice(0, 600);
    if (!question || keyPoints.length === 0) {
      throw Problems.validation({ question: ['A question needs its text and key points.'] });
    }
    const last = await this.prisma.interviewPrepQuestion.findFirst({
      where: { prepId },
      orderBy: { order: 'desc' },
      select: { order: true },
    });
    const saved = await this.prisma.interviewPrepQuestion.create({
      data: {
        prepId,
        order: (last?.order ?? -1) + 1,
        kind: 'TECHNICAL',
        topic: input.topic.trim().slice(0, 80) || 'Your question',
        question,
        keyPoints,
        difficulty: 3,
      },
    });
    return toQuestionView(saved);
  }

  // -- Practice ---------------------------------------------------------------

  async answer(
    userId: string,
    prepId: string,
    questionId: string,
    answer: string,
  ): Promise<PrepQuestionView & { review: SentToReview[] }> {
    const prep = await this.prisma.interviewPrep.findFirst({ where: { id: prepId, userId } });
    if (!prep) throw Problems.notFound('Interview prep');
    const question = await this.prisma.interviewPrepQuestion.findFirst({
      where: { id: questionId, prepId },
    });
    if (!question) throw Problems.notFound('Question');

    let grade: PrepAnswerGradeOutput;
    try {
      ({ result: grade } = await this.ai.run(userId, (provider) =>
        prepAnswerGraderAgent.run(
          provider,
          {
            question: question.question,
            keyPoints: question.keyPoints,
            answer,
            role: prep.role,
            resume: prep.resumeText,
          },
          { userId },
        ),
      ));
    } catch (error) {
      if (error instanceof NoUserAiError) throw Problems.aiUnavailable(error.message);
      throw Problems.aiUnavailable(describeAIFailure(error));
    }

    const saved = await this.prisma.interviewPrepQuestion.update({
      where: { id: questionId },
      data: {
        answer,
        score: grade.score,
        feedback: {
          mistakes: grade.mistakes ?? [],
          corrections: grade.corrections ?? [],
          improvedAnswer: grade.improvedAnswer || null,
          covered: grade.covered,
          missed: grade.missed,
          feedback: grade.feedback,
        } as Prisma.InputJsonObject,
        answeredAt: new Date(),
      },
    });
    // Under 6: a card in Learn's Review queue (with the plugin lesson that
    // teaches the topic, if any); 6 or more reviews a due card.
    const review =
      (await this.weak?.send(userId, [
        {
          source: 'prep',
          refId: question.id,
          topic: question.topic,
          question: question.question,
          score: grade.score,
          said: answer,
          better: grade.improvedAnswer || question.keyPoints.map((p) => `- ${p}`).join('\n'),
          note: grade.missed.length ? `You missed: ${grade.missed.join('; ')}.` : null,
          label: `From the prep${(prep.company ?? prep.role) ? ` · ${prep.company ?? prep.role}` : ''}`,
          prepId: prep.id,
          link: { kind: 'prep-question', prepId: prep.id, questionId: question.id },
        },
      ])) ?? [];
    return { ...toQuestionView(saved), review };
  }
}

function toQuestionView(q: InterviewPrepQuestion): PrepQuestionView {
  return {
    id: q.id,
    order: q.order,
    lessonId: q.lessonId,
    kind: q.kind,
    topic: q.topic,
    question: q.question,
    difficulty: q.difficulty,
    keyPoints: q.keyPoints,
    answer: q.answer,
    score: q.score,
    feedback: (q.feedback as PrepQuestionView['feedback']) ?? null,
    answeredAt: q.answeredAt?.toISOString() ?? null,
  };
}

function cleanTechnologies(list: string[] | undefined): string[] {
  return [...new Set((list ?? []).map((t) => t.trim()).filter(Boolean))].slice(0, 20);
}

function assertSomethingToPrepare(jobDescription: string | null, technologies: string[]): void {
  if (!jobDescription && technologies.length === 0) {
    throw Problems.validation({
      jobDescription: ['Add the job description, or the technologies to prepare.'],
    });
  }
}

function resumeData(resume: PrepResumeInput | null): {
  resumeText: string | null;
  resumeSource: string | null;
  resumeFileName: string | null;
} {
  const text = resume?.text.trim();
  if (!resume || !text) return { resumeText: null, resumeSource: null, resumeFileName: null };
  return {
    resumeText: text.slice(0, 30_000),
    resumeSource: resume.source,
    resumeFileName: resume.source === 'upload' ? resume.fileName?.trim() || null : null,
  };
}

/** Ready, upcoming preps with no lessons listed yet. */
function missingTopics(): Prisma.InterviewPrepWhereInput {
  return {
    status: 'READY',
    lessons: { none: {} },
    scheduledAt: { gt: new Date(Date.now() - DAY_MS) },
  };
}

/** Ready, upcoming preps without their basics yet. */
function missingBasics(): Prisma.InterviewPrepWhereInput {
  return {
    status: 'READY',
    companyBrief: { equals: Prisma.DbNull },
    scheduledAt: { gt: new Date(Date.now() - DAY_MS) },
  };
}

/** Ready, upcoming preps with a job description and no fit yet. */
function missingFit(): Prisma.InterviewPrepWhereInput {
  return {
    status: 'READY',
    jobDescription: { not: null },
    fit: { equals: Prisma.DbNull },
    scheduledAt: { gt: new Date(Date.now() - DAY_MS) },
  };
}

function toView(
  prep: PrepRow,
  mockInterviews: MockInterviewSummary[],
  catalogue: { id: string; name: string; slug: string }[] = [],
): PrepView {
  const questions = prep.questions;
  const answered = questions.filter((q) => q.score !== null);
  return {
    id: prep.id,
    company: prep.company,
    role: prep.role,
    jobDescription: prep.jobDescription,
    technologies: prep.technologies,
    includeDsa: prep.includeDsa,
    resume: prep.resumeText
      ? {
          source: (prep.resumeSource as ResumeSource | null) ?? 'pasted',
          fileName: prep.resumeFileName,
          chars: prep.resumeText.length,
          text: prep.resumeText,
        }
      : null,
    scheduledAt: prep.scheduledAt.toISOString(),
    status: prep.status,
    error: prep.error,
    generatedBy: (prep.generatedBy as UserAiSource | null) ?? null,
    plan: (prep.plan as PrepView['plan']) ?? null,
    fit: (prep.fit as PrepView['fit']) ?? null,
    companyBrief: (prep.companyBrief as PrepView['companyBrief']) ?? null,
    lessons: prep.lessons.map((l) => ({
      id: l.id,
      order: l.order,
      topic: l.topic,
      why: l.why,
      covers: l.covers,
      familiarity: l.familiarity === 'REFRESH' ? 'REFRESH' : 'NEW',
      status: l.status,
      error: l.error,
      content: (l.content as PrepLessonOutput | null) ?? null,
      learnedAt: l.learnedAt?.toISOString() ?? null,
      questionsStatus: (l.questionsStatus as PrepLessonView['questionsStatus']) ?? null,
      questionsError: l.questionsError,
      technologies: matchTechnologies(l.topic, catalogue).map((t) => ({ id: t.id, name: t.name })),
      area: l.area,
    })),
    jdSource: (prep.jdSource as JdSource | null) ?? null,
    applicationId: prep.links[0]?.applicationId ?? null,
    questions: questions.map(toQuestionView),
    progress: {
      answered: answered.length,
      total: questions.length,
      averageScore:
        answered.length > 0
          ? Math.round((answered.reduce((s, q) => s + (q.score ?? 0), 0) / answered.length) * 10) /
            10
          : null,
    },
    mockInterviews,
    createdAt: prep.createdAt.toISOString(),
  };
}

/** Where "Read in depth" goes: a Learn plugin lesson, or an old Learn technology. */
export type ReadInDepthTarget =
  | { pluginId: string; lessonId: string | null; name: string }
  | { technologyId: string; name: string };
