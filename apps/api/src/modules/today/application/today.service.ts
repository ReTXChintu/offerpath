import { Inject, Injectable } from '@nestjs/common';

import type { AppConfig } from '@offerpath/config';
import { type Prisma } from '@offerpath/database';
import {
  buildDayPlan,
  readDayProgress,
  type DayInterview,
  type DayPlan,
  type DayProgress,
} from '@offerpath/playgrounds';
import { learningDate } from '@offerpath/shared';

import { Problems } from '../../../common/http/problem-details.js';
import { APP_CONFIG } from '../../../infrastructure/config/config.module.js';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import { HubService } from '../../hub/application/hub.service.js';
import { PlaygroundsService } from '../../playgrounds/application/playgrounds.service.js';
import { RoutinesService, type RoutineView } from '../../routines/application/routines.service.js';
import {
  HuntViewsService,
  type UpcomingInterview,
} from '../../sync/application/hunt-views.service.js';
import { type JsonDoc, SyncService } from '../../sync/application/sync.service.js';
import { TechnologiesService } from '../../technologies/application/technologies.service.js';
import { EmployersService } from './employers.service.js';
import { type SkillGap, skillGaps } from '../domain/skill-gaps.js';

export interface GoalView {
  targetRoles: string[];
  targetCompanies: string[];
  locations: string[];
  targetDate: string | null;
  /** Whole days left until the target date, when there is one. */
  daysLeft: number | null;
}

export interface GoalInput {
  targetRoles?: string[];
  targetCompanies?: string[];
  locations?: string[];
  targetDate?: string | null;
}

/** One application that needs the user, for the plan's hunt section. */
export interface HuntTodo {
  applicationId: string;
  company: string;
  title: string;
  /** APPROVE: ready to review and approve. ANSWER: questions to answer. ACT: manual step. */
  action: 'APPROVE' | 'ANSWER' | 'ACT';
  questions: number;
}

export interface InterviewPrep extends UpcomingInterview {
  daysLeft: number;
  /** Catalogue technologies the job asks for, to practise before the day. */
  technologies: { id: string; name: string; onRoadmap: boolean }[];
}

/** A skill gap with where to close it. */
export interface SkillGapView extends SkillGap {
  onRoadmap: boolean;
  /** The Learn plugin (or its one lesson, when `lessonId` is set) that teaches it. */
  plugin: { pluginId: string; lessonId: string | null; name: string } | null;
}

export interface TodayView {
  date: string;
  startedAt: string | null;
  streak: number;
  goal: GoalView | null;
  learning: RoutineView;
  hunt: { todos: HuntTodo[]; approvals: number; questions: number };
  interviews: InterviewPrep[];
  skillGaps: SkillGapView[];
  desktopOnline: boolean;
}

/** "Start my day": today's plan and the user's place in it. */
export interface DayPlanView {
  date: string;
  startedAt: string | null;
  plan: DayPlan;
  progress: DayProgress;
  desktopOnline: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Interviews this close get a prep track on the plan. */
const PREP_WINDOW_DAYS = 14;

/**
 * The daily plan: one goal, one day.
 *
 * Assembled live each time, from parts that already know their own rules:
 * the learning routine (rule-based, from the roadmap), the hunt's to-dos
 * (the desktop's synced applications), interviews coming up with a prep
 * track, and the skills best-match jobs keep asking for. The `daily_plans`
 * row only records the day: when it was started and prepared ahead.
 */
@Injectable()
export class TodayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly routines: RoutinesService,
    private readonly sync: SyncService,
    private readonly hunt: HuntViewsService,
    private readonly technologies: TechnologiesService,
    private readonly hub: HubService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly playgrounds: PlaygroundsService,
    private readonly employers: EmployersService,
  ) {}

  learningToday(now = new Date()): Date {
    return learningDate(now, this.config.env.APP_TIMEZONE);
  }

  // -- Goal -----------------------------------------------------------------

  async goal(userId: string): Promise<GoalView | null> {
    const goal = await this.prisma.goal.findUnique({ where: { userId } });
    if (!goal) return null;
    const today = this.learningToday();
    return {
      targetRoles: goal.targetRoles,
      targetCompanies: goal.targetCompanies,
      locations: goal.locations,
      targetDate: goal.targetDate?.toISOString().slice(0, 10) ?? null,
      daysLeft: goal.targetDate
        ? Math.max(0, Math.round((goal.targetDate.getTime() - today.getTime()) / DAY_MS))
        : null,
    };
  }

  async setGoal(userId: string, input: GoalInput): Promise<GoalView> {
    const clean = (list?: string[]) =>
      list === undefined
        ? undefined
        : [...new Set(list.map((s) => s.trim()).filter(Boolean))].slice(0, 20);
    const data = {
      ...(input.targetRoles !== undefined ? { targetRoles: clean(input.targetRoles) } : {}),
      ...(input.targetCompanies !== undefined
        ? { targetCompanies: clean(input.targetCompanies) }
        : {}),
      ...(input.locations !== undefined ? { locations: clean(input.locations) } : {}),
      ...(input.targetDate !== undefined
        ? { targetDate: input.targetDate ? new Date(`${input.targetDate}T00:00:00.000Z`) : null }
        : {}),
    };
    await this.prisma.goal.upsert({ where: { userId }, create: { userId, ...data }, update: data });
    // The interview date the learning side plans toward follows the goal.
    if (input.targetDate !== undefined) {
      await this.prisma.userPreferences.updateMany({
        where: { userId },
        data: { interviewDate: data.targetDate ?? null },
      });
    }
    return (await this.goal(userId))!;
  }

  // -- The day ----------------------------------------------------------------

  async today(userId: string): Promise<TodayView> {
    const date = this.learningToday();
    const [goal, learning, todos, interviews, gaps, plan, streak] = await Promise.all([
      this.goal(userId),
      this.routines.today(userId),
      this.huntTodos(userId),
      this.interviewPrep(userId),
      this.skillGaps(userId, 5),
      this.prisma.dailyPlan.upsert({
        where: { userId_date: { userId, date } },
        create: { userId, date },
        update: {},
      }),
      this.streak(userId, date),
    ]);

    const summary = {
      learningMinutes: learning.totalMinutes,
      learningDone: learning.completedMinutes,
      approvals: todos.filter((t) => t.action === 'APPROVE').length,
      questions: todos.filter((t) => t.action === 'ANSWER').length,
      interviews: interviews.length,
    };
    await this.prisma.dailyPlan.update({
      where: { id: plan.id },
      data: { summary: summary as Prisma.InputJsonObject },
    });

    return {
      date: date.toISOString().slice(0, 10),
      startedAt: plan.startedAt?.toISOString() ?? null,
      streak,
      goal,
      learning,
      hunt: { todos, approvals: summary.approvals, questions: summary.questions },
      interviews,
      skillGaps: gaps,
      desktopOnline: this.hub.isDesktopOnline(userId),
    };
  }

  /** "Start my day". */
  async start(userId: string): Promise<TodayView> {
    const date = this.learningToday();
    await this.prisma.dailyPlan.upsert({
      where: { userId_date: { userId, date } },
      create: { userId, date, startedAt: new Date() },
      update: { startedAt: new Date() },
    });
    return this.today(userId);
  }

  // -- Start my day ------------------------------------------------------------

  /**
   * Today's plan for "Start my day" (`buildDayPlan`): what needs the user,
   * due review cards, the next interview's weak answers and Learn, with the
   * user's place in it. Approvals are only linked, never done from here.
   */
  async dayPlan(userId: string, tz?: string | null, now = new Date()): Promise<DayPlanView> {
    const date = this.learningToday(now);
    const [todos, employers, learn, interview, row] = await Promise.all([
      this.huntTodos(userId),
      this.employers.list(userId, now),
      this.playgrounds.today(userId, tz, now),
      this.nextInterview(userId, now),
      this.prisma.dailyPlan.upsert({
        where: { userId_date: { userId, date } },
        create: { userId, date },
        update: {},
      }),
    ]);
    const plan = buildDayPlan({
      todos,
      employers: employers.filter((e) => !e.older),
      reviews: learn.review,
      interview,
      learn: learn.routine.items,
      now,
      timeZone: validZone(tz) ?? this.config.env.APP_TIMEZONE,
    });
    return {
      date: date.toISOString().slice(0, 10),
      startedAt: row.startedAt?.toISOString() ?? null,
      plan,
      progress: readDayProgress(row.progress),
      desktopOnline: this.hub.isDesktopOnline(userId),
    };
  }

  /**
   * Saves the user's place in today's plan. Playing a step starts the day
   * (it counts for the streak, as "Start my day" always did). Never starts
   * anything by itself: only the user's own Start does.
   */
  async saveDayProgress(
    userId: string,
    progress: DayProgress,
    tz?: string | null,
  ): Promise<DayPlanView> {
    const date = this.learningToday();
    const clean = readDayProgress(progress);
    const starting = clean.current !== null || clean.done.length > 0;
    const existing = await this.prisma.dailyPlan.findUnique({
      where: { userId_date: { userId, date } },
      select: { startedAt: true },
    });
    const startedAt = existing?.startedAt ?? (starting ? new Date() : null);
    await this.prisma.dailyPlan.upsert({
      where: { userId_date: { userId, date } },
      create: { userId, date, startedAt, progress: clean as unknown as Prisma.InputJsonObject },
      update: { startedAt, progress: clean as unknown as Prisma.InputJsonObject },
    });
    return this.dayPlan(userId, tz);
  }

  /** The next interview with a prep (from now on), with its questions. */
  private async nextInterview(userId: string, now: Date): Promise<DayInterview | null> {
    const prep = await this.prisma.interviewPrep.findFirst({
      where: { userId, scheduledAt: { gt: now } },
      orderBy: { scheduledAt: 'asc' },
      select: {
        id: true,
        company: true,
        role: true,
        scheduledAt: true,
        questions: {
          orderBy: { order: 'asc' },
          select: { id: true, topic: true, question: true, score: true, answeredAt: true },
        },
      },
    });
    if (!prep) return null;
    return {
      prepId: prep.id,
      company: prep.company,
      role: prep.role,
      scheduledAt: prep.scheduledAt.toISOString(),
      questions: prep.questions.map((q) => ({
        ...q,
        answeredAt: q.answeredAt?.toISOString() ?? null,
      })),
    };
  }

  /**
   * Consecutive learning days, ending today or yesterday, on which the user
   * started their day or finished something in their routine.
   */
  async streak(userId: string, today: Date): Promise<number> {
    const since = new Date(today.getTime() - 400 * DAY_MS);
    const [plans, routines] = await Promise.all([
      this.prisma.dailyPlan.findMany({
        where: { userId, date: { gte: since }, startedAt: { not: null } },
        select: { date: true },
      }),
      this.prisma.routine.findMany({
        where: { userId, date: { gte: since }, completedMinutes: { gt: 0 } },
        select: { date: true },
      }),
    ]);
    const active = new Set([...plans, ...routines].map((r) => r.date.getTime()));
    let day = active.has(today.getTime()) ? today.getTime() : today.getTime() - DAY_MS;
    let count = 0;
    while (active.has(day)) {
      count += 1;
      day -= DAY_MS;
    }
    return count;
  }

  // -- Hunt → plan ------------------------------------------------------------

  async huntTodos(userId: string): Promise<HuntTodo[]> {
    const items = await this.hunt.applications(userId);
    const todos: HuntTodo[] = [];
    for (const { application, job } of items) {
      const status = application.status as string | undefined;
      const questions = Array.isArray(application.pendingQuestions)
        ? (application.pendingQuestions as JsonDoc[]).length
        : 0;
      // The status decides: an application keeps its questions after it was sent
      // or rejected, and those no longer need anyone.
      const action: HuntTodo['action'] | null =
        status === 'READY_FOR_REVIEW'
          ? 'APPROVE'
          : status === 'WAITING_FOR_USER'
            ? 'ANSWER'
            : status === 'MANUAL_ACTION_REQUIRED'
              ? 'ACT'
              : null;
      if (!action) continue;
      todos.push({
        applicationId: application.id as string,
        company: (job.company as string | undefined) ?? '',
        title: (job.title as string | undefined) ?? '',
        action,
        questions,
      });
    }
    const order = { ANSWER: 0, APPROVE: 1, ACT: 2 } as const;
    return todos.sort((a, b) => order[a.action] - order[b.action]);
  }

  // -- Interview call → prep -------------------------------------------------

  async interviewPrep(userId: string): Promise<InterviewPrep[]> {
    const now = new Date();
    const upcoming = (await this.hunt.upcomingInterviews(userId, now)).filter(
      (i) =>
        Date.parse(String(i.interview.scheduledAt)) - now.getTime() <= PREP_WINDOW_DAYS * DAY_MS,
    );
    if (upcoming.length === 0) return [];

    const [catalogue, mine] = await Promise.all([
      this.prisma.technology.findMany({ select: { id: true, slug: true, name: true } }),
      this.prisma.userTechnology.findMany({
        where: { userId, archivedAt: null },
        select: { technologyId: true },
      }),
    ]);
    const onRoadmap = new Set(mine.map((m) => m.technologyId));

    return Promise.all(
      upcoming.map(async (item) => {
        const job = await this.sync.fetchOne(userId, 'jobs', await this.jobIdOf(userId, item));
        const asked = [
          ...(Array.isArray(job?.skills) ? (job!.skills as unknown[]) : []),
          ...(Array.isArray(job?.requirements) ? (job!.requirements as unknown[]) : []),
        ]
          .filter((s): s is string => typeof s === 'string')
          .join(' ')
          .toLowerCase();
        const technologies = catalogue
          .filter((t) => asked.includes(t.name.toLowerCase()) || asked.includes(t.slug))
          .map((t) => ({ id: t.id, name: t.name, onRoadmap: onRoadmap.has(t.id) }))
          .slice(0, 6);
        return {
          ...item,
          daysLeft: Math.max(
            0,
            Math.ceil((Date.parse(String(item.interview.scheduledAt)) - now.getTime()) / DAY_MS),
          ),
          technologies,
        };
      }),
    );
  }

  private async jobIdOf(userId: string, item: UpcomingInterview): Promise<string> {
    const application = await this.sync.fetchOne(userId, 'applications', item.applicationId);
    return (application?.jobId as string | undefined) ?? '';
  }

  // -- Hunt → learn ---------------------------------------------------------

  async skillGaps(userId: string, limit = 10): Promise<SkillGapView[]> {
    const [analyses, catalogue, mine] = await Promise.all([
      this.sync.fetchAll(userId, 'job_analyses'),
      this.prisma.technology.findMany({ select: { id: true, slug: true, name: true } }),
      this.prisma.userTechnology.findMany({
        where: { userId, archivedAt: null },
        select: { technologyId: true },
      }),
    ]);
    const onRoadmap = new Set(mine.map((m) => m.technologyId));
    return skillGaps(analyses, catalogue, limit).map((gap) => ({
      ...gap,
      onRoadmap: gap.technology ? onRoadmap.has(gap.technology.id) : false,
      plugin: this.playgrounds.lessonFor(gap.skill),
    }));
  }

  /** Puts a gap's technology on the roadmap, at high priority. */
  async addGapToRoadmap(userId: string, technologyId: string): Promise<void> {
    const technology = await this.prisma.technology.findUnique({ where: { id: technologyId } });
    if (!technology) throw Problems.notFound('Technology');
    await this.technologies.add(userId, {
      technologyId,
      priority: 'HIGH',
      targetProficiency: 'WORKING',
      interviewImportance: 4,
      frequency: 'FREQUENT',
      existingKnowledge: null,
    });
  }
}

/** A time zone the runtime knows, or null. */
function validZone(tz?: string | null): string | null {
  if (!tz) return null;
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: tz });
    return tz;
  } catch {
    return null;
  }
}
