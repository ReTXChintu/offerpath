import { Inject, Injectable, Optional } from '@nestjs/common';
import { enforceNoCode } from '@offerpath/ai';
import type { AppConfig } from '@offerpath/config';
import {
  addDaysToKey,
  awardMedal,
  buildLearnToday,
  buildTrack,
  type LearnTrack,
  DAILY_PLUGIN_ID,
  mergeMedals,
  REQUIRED_PLUGIN_IDS,
  swapDaily,
  todaysDaily,
  computeStreak,
  matchSkill,
  normalizeSkill,
  firstReview,
  pickFocus,
  nextReview,
  planUpdate,
  reviewReason,
  MAX_EVENT_MS,
  minutesOf,
  type InstalledPluginView,
  type LearnFocus,
  type LearnSummary,
  type Medal,
  type MedalRecord,
  type LearnToday,
  type OutlineStep,
  type PhoneContent,
  type ReviewCardContent,
  type ReviewReason,
  type ReviewItemView,
  type StepEventInput,
  type StepEventReply,
  type StepProgressView,
  type StudyDayView,
} from '@offerpath/playgrounds';
import { catalogue, defaultPluginIds, loadPhoneContent } from '@offerpath/plugins';
import { learningDayKey } from '@offerpath/shared';

import { Problems } from '../../../common/http/problem-details.js';
import { APP_CONFIG } from '../../../infrastructure/config/config.module.js';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';

import { SyncService } from '../../sync/application/sync.service.js';
import { skillGaps } from '../../today/domain/skill-gaps.js';

import { PlaygroundRegistryService } from './playground-registry.service.js';

/** How many learning days the summary carries (the progress page's 5-week calendar). */
export const SUMMARY_DAYS = 35;
/** The skills the user's jobs ask for are read again after this long. */
const WANTED_FOR_MS = 10 * 60_000;
/** How many of them are looked at for one a plugin teaches. */
const WANTED_SKILLS = 30;
/** Lessons the assistant added stay on Today this many learning days, until done. */
export const PICK_DAYS = 7;

interface StepProgressRow {
  pluginId: string;
  stepId: string;
  status: string;
  contentHash: string;
  attempts: number;
  hintsUsed: number;
  solutionSeen: boolean;
  seconds: number;
  firstPassedAt: Date | null;
  lastAt: Date;
  medal?: string | null;
  bronzeOn?: Date | null;
  silverOn?: Date | null;
  goldOn?: Date | null;
  bestSeconds?: number | null;
}

/** One medal record as the old localStorage kept it, for the one-time import. */
export interface MedalImport {
  /** `lessonId/stepId`. */
  stepId: string;
  medal: Medal;
  bronzeOn?: string | null;
  silverOn?: string | null;
  bestSeconds?: number | null;
}

interface StudyDayRow {
  date: Date;
  seconds: number;
  steps: number;
  goalMet: boolean;
}

/** An interview stays "next" until a few hours after it started (as on the desktop). */
const NEXT_INTERVIEW_GRACE_MS = 3 * 3_600_000;

/** What a Learn track needs of a prep. */
const TRACK_PREP = {
  id: true,
  company: true,
  role: true,
  scheduledAt: true,
  technologies: true,
  lessons: {
    select: { id: true, order: true, topic: true, area: true, status: true, learnedAt: true },
    orderBy: { order: 'asc' as const },
  },
};

const keyOf = (date: Date) => date.toISOString().slice(0, 10);
const dateOf = (key: string) => new Date(`${key}T00:00:00.000Z`);

const MEDALS = new Set<string>(['BRONZE', 'SILVER', 'GOLD']);
const keyOrNull = (date: Date | null | undefined) => (date ? keyOf(date) : null);
const dateOrNull = (key: string | null | undefined) => (key ? dateOf(key) : null);

/** A row's medals as the shared rules see them. */
export function medalRecord(row: StepProgressRow | null | undefined): MedalRecord {
  return {
    medal: row?.medal && MEDALS.has(row.medal) ? (row.medal as Medal) : null,
    bronzeOn: keyOrNull(row?.bronzeOn),
    silverOn: keyOrNull(row?.silverOn),
    goldOn: keyOrNull(row?.goldOn),
    bestSeconds: row?.bestSeconds ?? null,
  };
}

const medalColumns = (r: MedalRecord) => ({
  medal: r.medal,
  bronzeOn: dateOrNull(r.bronzeOn),
  silverOn: dateOrNull(r.silverOn),
  goldOn: dateOrNull(r.goldOn),
  bestSeconds: r.bestSeconds ?? null,
});

export function stepView(row: StepProgressRow): StepProgressView {
  const medals = row.medal ? medalRecord(row) : null;
  return {
    pluginId: row.pluginId,
    stepId: row.stepId,
    status: row.status === 'PASSED' ? 'PASSED' : 'STARTED',
    contentHash: row.contentHash,
    attempts: row.attempts,
    hintsUsed: row.hintsUsed,
    solutionSeen: row.solutionSeen,
    seconds: row.seconds,
    firstPassedAt: row.firstPassedAt?.toISOString() ?? null,
    lastAt: row.lastAt.toISOString(),
    ...(medals ? medals : {}),
  };
}

const dayView = (key: string, row?: StudyDayRow): StudyDayView => ({
  date: key,
  minutes: minutesOf(row?.seconds ?? 0),
  steps: row?.steps ?? 0,
  goalMet: row?.goalMet ?? false,
});

/**
 * Learn's server side (docs/learn.md): what the user installed, their
 * progress per plugin step, study days and the streak. Plugin files never
 * reach the server; the pages run the checks and report events.
 */
@Injectable()
export class PlaygroundsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Optional()
    private readonly registry: PlaygroundRegistryService = new PlaygroundRegistryService(),
    @Optional() private readonly sync?: SyncService,
  ) {}

  /** The device's zone when it sent a valid one, else the server's. */
  zoneFor(tz?: string | null): string {
    if (tz) {
      try {
        new Intl.DateTimeFormat('en-US', { timeZone: tz });
        return tz;
      } catch {
        // An unknown zone name: use the server's.
      }
    }
    return this.config.env.APP_TIMEZONE;
  }

  todayKey(tz?: string | null, now = new Date()): string {
    return learningDayKey(now, this.zoneFor(tz));
  }

  async goalMinutes(userId: string): Promise<number> {
    const prefs = await this.prisma.userPreferences.findUnique({
      where: { userId },
      select: { learnGoalMinutes: true },
    });
    return prefs?.learnGoalMinutes ?? 20;
  }

  async setGoalMinutes(userId: string, minutes: number): Promise<number> {
    await this.prisma.userPreferences.upsert({
      where: { userId },
      create: { userId, learnGoalMinutes: minutes },
      update: { learnGoalMinutes: minutes },
    });
    return minutes;
  }

  async progress(userId: string, pluginId?: string): Promise<StepProgressView[]> {
    const rows = await this.prisma.stepProgress.findMany({
      where: { userId, ...(pluginId ? { pluginId } : {}) },
      orderBy: { lastAt: 'desc' },
    });
    return rows.map(stepView);
  }

  private async studyDays(userId: string, today: string): Promise<StudyDayView[]> {
    const from = addDaysToKey(today, -(SUMMARY_DAYS - 1));
    const rows = await this.prisma.studyDay.findMany({
      where: { userId, date: { gte: dateOf(from), lte: dateOf(today) } },
    });
    const byKey = new Map(rows.map((r) => [keyOf(r.date), r]));
    return Array.from({ length: SUMMARY_DAYS }, (_, i) => {
      const key = addDaysToKey(from, i);
      return dayView(key, byKey.get(key));
    });
  }

  /** Days with the goal met, for the streak (all of them: a streak can be long). */
  private async streakFor(userId: string, today: string) {
    const rows = await this.prisma.studyDay.findMany({
      where: { userId, goalMet: true },
      select: { date: true, goalMet: true },
      orderBy: { date: 'desc' },
      take: 400,
    });
    return computeStreak(
      rows.map((r) => ({ date: keyOf(r.date), goalMet: r.goalMet })),
      today,
    );
  }

  async installed(userId: string): Promise<InstalledPluginView[] | null> {
    let rows = await this.prisma.userPlugin.findMany({ where: { userId } });
    // Until the user installs or removes one, the built-ins count as installed.
    if (!rows.length) return null;
    // Required plugins (the daily missions) are always there, also for an
    // account that chose its plugins before they existed.
    const missing = REQUIRED_PLUGIN_IDS.filter(
      (id) => !rows.some((r) => r.pluginId === id && !r.removedAt),
    );
    if (missing.length) {
      for (const pluginId of missing) {
        const plugin = catalogue.find((p) => p.manifest.id === pluginId);
        if (!plugin) continue;
        await this.prisma.userPlugin.upsert({
          where: { userId_pluginId: { userId, pluginId } },
          create: { userId, pluginId, version: plugin.manifest.version },
          update: { removedAt: null },
        });
      }
      rows = await this.prisma.userPlugin.findMany({ where: { userId } });
    }
    return rows
      .filter((r) => !r.removedAt)
      .map((r) => ({
        pluginId: r.pluginId,
        version: r.version,
        installedAt: r.installedAt.toISOString(),
      }));
  }

  /**
   * Every plugin step in review, soonest first; the pages show the due ones
   * today. The Review queue's other cards (preps, mocks, Recall…) come from
   * `GET /review/queue` (ReviewQueueService).
   */
  async review(userId: string): Promise<ReviewItemView[]> {
    const rows = await this.prisma.reviewItem.findMany({
      where: { userId, source: 'plugin' },
      orderBy: { dueAt: 'asc' },
      take: 50,
    });
    return rows.map((r) => ({
      pluginId: r.pluginId,
      stepId: r.stepId,
      reason: r.reason,
      dueAt: r.dueAt.toISOString(),
      repetitions: r.repetitions,
      intervalDays: r.intervalDays,
      hasVariant: r.variant !== null,
    }));
  }

  async summary(userId: string, tz?: string | null, now = new Date()): Promise<LearnSummary> {
    const today = this.todayKey(tz, now);
    // A newer plugin version (an app update or a published one) keeps progress.
    await this.syncVersions(userId);
    const [goalMinutes, days, streak, progress, installed, review, picks] = await Promise.all([
      this.goalMinutes(userId),
      this.studyDays(userId, today),
      this.streakFor(userId, today),
      this.progress(userId),
      this.installed(userId),
      this.review(userId),
      this.picks(userId, today),
    ]);
    const [mission, focus] = await Promise.all([
      this.dailyMission(userId, today, progress),
      this.focus(userId, today, progress),
    ]);
    return {
      goalMinutes,
      today: days[days.length - 1] ?? dayView(today),
      streak,
      days,
      progress,
      installed,
      review,
      picks,
      mission,
      focus,
    };
  }

  private readonly wantedCache = new Map<string, { at: number; wanted: LearnFocus[] }>();

  /** The skills the user's best-match jobs ask for that a plugin teaches, most wanted first. */
  private async wantedSkills(userId: string, now = Date.now()): Promise<LearnFocus[]> {
    if (!this.sync) return [];
    const kept = this.wantedCache.get(userId);
    if (kept && now - kept.at < WANTED_FOR_MS) return kept.wanted;
    const analyses = await this.sync.fetchAll(userId, 'job_analyses');
    const wanted = skillGaps(analyses, [], WANTED_SKILLS).flatMap(({ skill, jobs }) => {
      const lesson = this.lessonFor(skill);
      return lesson ? [{ skill, jobs, pluginId: lesson.pluginId, lessonId: lesson.lessonId }] : [];
    });
    this.wantedCache.set(userId, { at: now, wanted });
    return wanted;
  }

  /** The skill today's session is about (`loop/focus.ts`), the same on every device. */
  private async focus(
    userId: string,
    today: string,
    progress: StepProgressView[],
  ): Promise<LearnFocus | null> {
    const passed = new Set(
      progress.filter((p) => p.status === 'PASSED').map((p) => `${p.pluginId}|${p.stepId}`),
    );
    return pickFocus(
      await this.wantedSkills(userId),
      catalogue.filter((p) => p.manifest.id !== DAILY_PLUGIN_ID),
      (pluginId, key) => passed.has(`${pluginId}|${key}`),
      today,
    );
  }

  /** The missions plugin's step keys in order, and the user's medals on them. */
  private dailySteps(progress: StepProgressView[]) {
    const plugin = catalogue.find((p) => p.manifest.id === DAILY_PLUGIN_ID);
    const keys = plugin ? plugin.lessons.flatMap((l) => l.steps.map((s) => s.key)) : [];
    const records = new Map<string, MedalRecord>(
      progress
        .filter((p) => p.pluginId === DAILY_PLUGIN_ID)
        .map((p) => [
          p.stepId,
          {
            medal: p.medal ?? null,
            bronzeOn: p.bronzeOn ?? null,
            silverOn: p.silverOn ?? null,
            goldOn: p.goldOn ?? null,
            bestSeconds: p.bestSeconds ?? null,
          },
        ]),
    );
    return { keys, records };
  }

  /**
   * Today's daily mission (`loop/daily.ts`): the one kept on today's study
   * day, else a new pick, kept from now on so every device sees the same.
   */
  async dailyMission(
    userId: string,
    today: string,
    progress?: StepProgressView[],
  ): Promise<string | null> {
    const date = dateOf(today);
    const where = { userId_date: { userId, date } };
    const day = await this.prisma.studyDay.findUnique({ where, select: { mission: true } });
    const { keys, records } = this.dailySteps(
      progress ?? (await this.progress(userId, DAILY_PLUGIN_ID)),
    );
    const pick = todaysDaily(keys, records, today, day?.mission);
    if (pick && pick !== day?.mission) {
      await this.prisma.studyDay.upsert({
        where,
        create: { userId, date, mission: pick },
        update: { mission: pick },
      });
    }
    return pick;
  }

  /** "Give me another one": another mission for today, no questions asked. */
  async swapMission(userId: string, tz?: string | null): Promise<{ mission: string | null }> {
    const today = this.todayKey(tz);
    const current = await this.dailyMission(userId, today);
    const { keys, records } = this.dailySteps(await this.progress(userId, DAILY_PLUGIN_ID));
    const mission = swapDaily(keys, records, today, current);
    const date = dateOf(today);
    await this.prisma.studyDay.upsert({
      where: { userId_date: { userId, date } },
      create: { userId, date, mission },
      update: { mission },
    });
    return { mission };
  }

  /**
   * The old missions' medals from a browser's localStorage, once: each is
   * merged into the step's progress (the better medal, the earliest days,
   * the best time) and the step counts as passed. Unknown steps are skipped.
   */
  async importMedals(
    userId: string,
    pluginId: string,
    records: MedalImport[],
  ): Promise<{ imported: number; progress: StepProgressView[] }> {
    const plugin = this.knownPlugin(pluginId);
    const steps = new Map(plugin.lessons.flatMap((l) => l.steps.map((s) => [s.key, s])));
    let imported = 0;
    for (const r of records) {
      const step = steps.get(r.stepId);
      if (!step || !MEDALS.has(r.medal)) continue;
      const where = { userId_pluginId_stepId: { userId, pluginId, stepId: r.stepId } };
      const existing = await this.prisma.stepProgress.findUnique({ where });
      const incoming: MedalRecord = {
        medal: r.medal,
        bronzeOn: r.bronzeOn ?? r.silverOn ?? null,
        silverOn: r.medal === 'BRONZE' ? null : (r.silverOn ?? null),
        goldOn: null,
        bestSeconds: r.bestSeconds ?? null,
      };
      const merged = mergeMedals(existing ? medalRecord(existing) : null, incoming);
      const passedAt = merged.bronzeOn ? dateOf(merged.bronzeOn) : new Date();
      await this.prisma.stepProgress.upsert({
        where,
        create: {
          userId,
          pluginId,
          stepId: r.stepId,
          status: 'PASSED',
          contentHash: step.contentHash,
          pluginVersion: plugin.manifest.version,
          firstPassedAt: passedAt,
          lastAt: new Date(),
          ...medalColumns(merged),
        },
        update: {
          status: 'PASSED',
          ...(existing?.firstPassedAt ? {} : { firstPassedAt: passedAt }),
          ...medalColumns(merged),
        },
      });
      imported++;
    }
    return { imported, progress: await this.progress(userId, pluginId) };
  }

  /** Lessons added to Learn in the last week, newest first, each once. */
  private async picks(userId: string, today: string): Promise<string[]> {
    const rows = await this.prisma.studyDay.findMany({
      where: { userId, date: { gte: dateOf(addDaysToKey(today, -(PICK_DAYS - 1))) } },
      select: { picks: true, date: true },
      orderBy: { date: 'desc' },
    });
    return [...new Set(rows.flatMap((r) => [...(r.picks ?? [])].reverse()))];
  }

  /**
   * Adds a plugin lesson to today's Learn (the assistant's ADD_TO_TODAY).
   * Returns false when it is there already.
   */
  async pickForToday(
    userId: string,
    pluginId: string,
    lessonId: string,
    tz?: string | null,
  ): Promise<boolean> {
    const date = dateOf(this.todayKey(tz));
    const key = `${pluginId}/${lessonId}`;
    const where = { userId_date: { userId, date } };
    const day = await this.prisma.studyDay.findUnique({ where, select: { picks: true } });
    if (day?.picks.includes(key)) return false;
    await this.prisma.studyDay.upsert({
      where,
      create: { userId, date, picks: [key] },
      update: { picks: { push: key } },
    });
    return true;
  }

  /**
   * Learn's day for the phone (plan phase 7), which has no plugin catalogue:
   * the routine, the plugins, due review cards, readiness for the next
   * interview and the totals, from the same rules as the desktop's Today card.
   */
  async today(userId: string, tz?: string | null, now = new Date()): Promise<LearnToday> {
    const [summary, goal] = await Promise.all([
      this.summary(userId, tz, now),
      this.nextInterviewGoal(userId, now),
    ]);
    return buildLearnToday({ summary, catalogue, goal, now, defaults: defaultPluginIds });
  }

  /** The next interview's skills: its job's technologies and its "Learn first" topics. */
  private async nextInterviewGoal(
    userId: string,
    now: Date,
  ): Promise<{ label: string; skills: string[] } | null> {
    const prep = await this.prisma.interviewPrep.findFirst({
      where: { userId, scheduledAt: { gt: new Date(now.getTime() - NEXT_INTERVIEW_GRACE_MS) } },
      orderBy: { scheduledAt: 'asc' },
      select: {
        company: true,
        role: true,
        scheduledAt: true,
        technologies: true,
        lessons: { select: { topic: true }, orderBy: { order: 'asc' } },
      },
    });
    if (!prep) return null;
    const seen = new Set<string>();
    const skills = [...prep.technologies, ...prep.lessons.map((l) => l.topic)].filter((s) => {
      const k = s.trim().toLowerCase();
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    const when = prep.scheduledAt.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      timeZone: this.config.env.APP_TIMEZONE,
    });
    return { label: `${prep.company ?? prep.role ?? 'Next'} interview · ${when}`, skills };
  }

  /**
   * The Learn tracks of the user's upcoming interviews (docs/learn.md
   * "Learn tracks"), soonest first: each prep's "Learn first" as plugin
   * lessons, with the prep's own lessons where no plugin teaches the topic.
   */
  async tracks(userId: string, now = new Date()): Promise<LearnTrack[]> {
    const preps = await this.prisma.interviewPrep.findMany({
      where: { userId, scheduledAt: { gt: new Date(now.getTime() - NEXT_INTERVIEW_GRACE_MS) } },
      orderBy: { scheduledAt: 'asc' },
      select: TRACK_PREP,
    });
    return this.tracksOf(userId, preps);
  }

  /** One interview's Learn track, also for a past interview. */
  async track(userId: string, prepId: string): Promise<LearnTrack> {
    const prep = await this.prisma.interviewPrep.findFirst({
      where: { id: prepId, userId },
      select: TRACK_PREP,
    });
    if (!prep) throw Problems.notFound('Interview prep');
    return (await this.tracksOf(userId, [prep]))[0]!;
  }

  private async tracksOf(
    userId: string,
    preps: {
      id: string;
      company: string | null;
      role: string | null;
      scheduledAt: Date;
      technologies: string[];
      lessons: {
        id: string;
        order: number;
        topic: string;
        area: string | null;
        status: string;
        learnedAt: Date | null;
      }[];
    }[],
  ): Promise<LearnTrack[]> {
    if (!preps.length) return [];
    const [progress, installedRows] = await Promise.all([
      this.progress(userId),
      this.installed(userId),
    ]);
    const installed = new Set(
      installedRows === null ? defaultPluginIds : installedRows.map((p) => p.pluginId),
    );
    const passed = new Set(
      progress.filter((p) => p.status === 'PASSED').map((p) => `${p.pluginId}|${p.stepId}`),
    );
    const started = new Set(progress.map((p) => `${p.pluginId}|${p.stepId}`));
    const plugins = catalogue.filter((p) => p.manifest.id !== DAILY_PLUGIN_ID);
    return preps.map((prep) =>
      buildTrack({
        prep: {
          ...prep,
          scheduledAt: prep.scheduledAt.toISOString(),
          lessons: prep.lessons.map((l) => ({
            ...l,
            learnedAt: l.learnedAt?.toISOString() ?? null,
          })),
        },
        plugins,
        installed,
        isPassed: (pluginId, key) => passed.has(`${pluginId}|${key}`),
        isStarted: (pluginId, key) => started.has(`${pluginId}|${key}`),
      }),
    );
  }

  /**
   * A plugin's reading content for the phone: lessons, steps, read-and-predict
   * questions and its interview questions. Plugin hints are rungs below the
   * solution, so they pass through the tutor policy's `enforceNoCode` here,
   * as on the desktop; the solution itself is never sent.
   */
  content(pluginId: string): PhoneContent {
    this.knownPlugin(pluginId);
    const content = loadPhoneContent(pluginId);
    if (!content) throw Problems.notFound('Plugin');
    return {
      ...content,
      lessons: content.lessons.map((lesson) => ({
        ...lesson,
        steps: lesson.steps.map((step) => ({
          ...step,
          hints: step.hints.map(
            (hint, i) => enforceNoCode(i === 0 ? 'SMALL_HINT' : 'HINT', hint).text,
          ),
        })),
      })),
    };
  }

  /**
   * One thing that happened on a step: updates its progress and the study
   * day in one call. Time is capped per event, so a tab left open does not
   * count as study.
   */
  async recordEvent(
    userId: string,
    pluginId: string,
    stepId: string,
    input: StepEventInput,
    now = new Date(),
  ): Promise<StepEventReply> {
    const seconds = Math.round(Math.min(Math.max(input.ms ?? 0, 0), MAX_EVENT_MS) / 1000);
    const passed = input.type === 'PASS';
    const where = { userId_pluginId_stepId: { userId, pluginId, stepId } };
    const existing = await this.prisma.stepProgress.findUnique({ where });
    const firstPass = passed && existing?.status !== 'PASSED';
    const today = this.todayKey(input.tz, now);
    // A step with medals: the pass is judged by the shared rules, on this learning day.
    const medals =
      passed && input.medal ? awardMedal(medalRecord(existing), input.medal, today) : null;

    const row = await this.prisma.stepProgress.upsert({
      where,
      create: {
        userId,
        pluginId,
        stepId,
        status: passed ? 'PASSED' : 'STARTED',
        contentHash: input.contentHash,
        pluginVersion: input.pluginVersion,
        attempts: input.type === 'CHECK' ? 1 : 0,
        hintsUsed: input.type === 'HINT' ? 1 : 0,
        solutionSeen: input.type === 'SOLUTION',
        seconds,
        firstPassedAt: passed ? now : null,
        lastAt: now,
        ...(medals ? medalColumns(medals.record) : {}),
      },
      update: {
        ...(passed ? { status: 'PASSED', contentHash: input.contentHash } : {}),
        ...(firstPass ? { firstPassedAt: now } : {}),
        pluginVersion: input.pluginVersion,
        ...(input.type === 'CHECK' ? { attempts: { increment: 1 } } : {}),
        ...(input.type === 'HINT' ? { hintsUsed: { increment: 1 } } : {}),
        ...(input.type === 'SOLUTION' ? { solutionSeen: true } : {}),
        seconds: { increment: seconds },
        lastAt: now,
        ...(medals ? medalColumns(medals.record) : {}),
      },
    });

    if (passed) await this.reviewAfterPass(userId, pluginId, stepId, input, now);

    const goal = await this.goalMinutes(userId);
    const date = dateOf(today);
    const day = await this.prisma.studyDay.upsert({
      where: { userId_date: { userId, date } },
      create: { userId, date, seconds, steps: firstPass ? 1 : 0 },
      update: {
        seconds: { increment: seconds },
        ...(firstPass ? { steps: { increment: 1 } } : {}),
      },
    });
    const goalMet = day.seconds >= goal * 60;
    if (goalMet !== day.goalMet) {
      await this.prisma.studyDay.update({
        where: { userId_date: { userId, date } },
        data: { goalMet },
      });
    }
    return {
      progress: stepView(row),
      today: dayView(today, { ...day, goalMet }),
      streak: await this.streakFor(userId, today),
      ...(medals ? { won: medals.won, newBest: medals.newBest } : {}),
    };
  }

  /**
   * Installs a plugin, or updates it to the registry's latest version.
   * Progress is keyed by step, so it stays (plan 3.7): see `applyUpdate`.
   */
  async install(
    userId: string,
    pluginId: string,
    now = new Date(),
  ): Promise<InstalledPluginView[]> {
    const plugin = await this.registry.find(pluginId);
    if (!plugin) throw Problems.notFound('Plugin');
    const { version } = plugin.manifest;
    await this.ensureInstalledRows(userId);
    const before = (await this.prisma.userPlugin.findMany({ where: { userId } })).find(
      (r) => r.pluginId === pluginId,
    );
    await this.prisma.userPlugin.upsert({
      where: { userId_pluginId: { userId, pluginId } },
      create: { userId, pluginId, version },
      update: { version, removedAt: null, installedAt: new Date() },
    });
    if (before && before.version !== version)
      await this.applyUpdate(userId, pluginId, plugin.steps, now);
    return (await this.installed(userId)) ?? [];
  }

  /**
   * What an update does to progress (plan 3.7, `planUpdate`): a renamed step
   * takes its progress along (`formerIds`); a passed step whose task or
   * checks changed stays passed and goes to review once, marked UPDATED; a
   * removed step keeps its history.
   */
  async applyUpdate(userId: string, pluginId: string, steps: OutlineStep[], now = new Date()) {
    const rows = await this.prisma.stepProgress.findMany({ where: { userId, pluginId } });
    const plan = planUpdate(rows, steps);
    for (const { from, to } of plan.renames) {
      await this.prisma.stepProgress.update({
        where: { userId_pluginId_stepId: { userId, pluginId, stepId: from } },
        data: { stepId: to },
      });
      await this.prisma.reviewItem.updateMany({
        where: { userId, pluginId, stepId: from },
        data: { stepId: to },
      });
    }
    for (const stepId of plan.review) {
      const where = { userId_pluginId_stepId: { userId, pluginId, stepId } };
      if (await this.prisma.reviewItem.findUnique({ where })) continue;
      const first = firstReview(now);
      await this.prisma.reviewItem.create({
        data: {
          userId,
          pluginId,
          stepId,
          reason: 'UPDATED',
          easeFactor: first.easeFactor,
          intervalDays: first.intervalDays,
          repetitions: first.repetitions,
          lapses: first.lapses,
          dueAt: now,
        },
      });
    }
    return plan;
  }

  /**
   * Installed plugins whose version is behind the registry (a new app build
   * ships a newer built-in): record the new version and update progress.
   */
  async syncVersions(userId: string, now = new Date()): Promise<void> {
    const rows = await this.prisma.userPlugin.findMany({ where: { userId } });
    const stale = rows.filter((r) => !r.removedAt);
    if (!stale.length) return;
    const { plugins } = await this.registry.view();
    for (const row of stale) {
      const plugin = plugins.find((p) => p.manifest.id === row.pluginId);
      if (!plugin || plugin.manifest.version === row.version) continue;
      await this.prisma.userPlugin.upsert({
        where: { userId_pluginId: { userId, pluginId: row.pluginId } },
        create: { userId, pluginId: row.pluginId, version: plugin.manifest.version },
        update: { version: plugin.manifest.version },
      });
      await this.applyUpdate(userId, row.pluginId, plugin.steps, now);
    }
  }

  /** The registry: every plugin, its latest version, sizes and files. */
  catalogue() {
    return this.registry.view();
  }

  /** Removes a plugin; progress stays, so installing it again brings it back. */
  async uninstall(userId: string, pluginId: string): Promise<InstalledPluginView[]> {
    if (REQUIRED_PLUGIN_IDS.includes(pluginId))
      throw Problems.badRequest(
        'This plugin is part of Today (the daily mission), so it stays installed.',
      );
    await this.ensureInstalledRows(userId);
    await this.prisma.userPlugin.updateMany({
      where: { userId, pluginId, removedAt: null },
      data: { removedAt: new Date() },
    });
    return (await this.installed(userId)) ?? [];
  }

  /**
   * Spaced review (packages/playgrounds loop/review.ts): a pass that was hard
   * (red runs, a hint, the solution) puts the step in review for tomorrow; a
   * pass of a due review reschedules it with SM-2, or takes it out after
   * clean reviews.
   */
  private async reviewAfterPass(
    userId: string,
    pluginId: string,
    stepId: string,
    input: StepEventInput,
    now: Date,
  ) {
    const attempt = input.attempt ?? { failedRuns: 0, hints: 0, solution: false };
    const where = { userId_pluginId_stepId: { userId, pluginId, stepId } };
    const item = await this.prisma.reviewItem.findUnique({ where });
    if (item) {
      if (item.dueAt > now) return;
      const next = nextReview(item, attempt, true, now);
      if (next.graduated) {
        await this.prisma.reviewItem.delete({ where });
        return;
      }
      await this.prisma.reviewItem.update({
        where,
        data: {
          easeFactor: next.easeFactor,
          intervalDays: next.intervalDays,
          repetitions: next.repetitions,
          lapses: next.lapses,
          dueAt: next.dueAt,
          lastReviewedAt: now,
        },
      });
      return;
    }
    const reason = reviewReason(attempt);
    if (!reason) return;
    const first = firstReview(now);
    await this.prisma.reviewItem.create({
      data: {
        userId,
        pluginId,
        stepId,
        reason,
        easeFactor: first.easeFactor,
        intervalDays: first.intervalDays,
        repetitions: first.repetitions,
        lapses: first.lapses,
        dueAt: first.dueAt,
      },
    });
  }

  /**
   * Puts a step in review for tomorrow (a low explain-back), unless it is
   * there already. Returns whether it was added.
   */
  async addReview(
    userId: string,
    pluginId: string,
    stepId: string,
    reason: ReviewReason,
    now = new Date(),
    card?: ReviewCardContent,
  ): Promise<boolean> {
    const where = { userId_pluginId_stepId: { userId, pluginId, stepId } };
    const existing = await this.prisma.reviewItem.findUnique({ where });
    if (existing) {
      // What was missed this time goes on the card the step has already.
      if (card) await this.prisma.reviewItem.update({ where, data: { card: card as never } });
      return false;
    }
    const first = firstReview(now);
    await this.prisma.reviewItem.create({
      data: {
        userId,
        pluginId,
        stepId,
        reason,
        ...(card ? { card: card as never } : {}),
        easeFactor: first.easeFactor,
        intervalDays: first.intervalDays,
        repetitions: first.repetitions,
        lapses: first.lapses,
        dueAt: first.dueAt,
      },
    });
    return true;
  }

  /**
   * The plugin lesson that teaches a topic hands-on, for "Read in depth" and
   * the assistant: a lesson-level match first, else the plugin (lessonId null).
   */
  lessonFor(
    topic: string,
    pluginId?: string,
  ): { pluginId: string; lessonId: string | null; name: string } | null {
    // A plugin whose own topic it is ("PostgreSQL" is SQL's) comes before a
    // lesson of another plugin that only names it; then the narrowest match.
    const n = normalizeSkill(topic);
    const ownTopic = (id: string) =>
      [...this.knownPlugin(id).manifest.topics, id].map(normalizeSkill).includes(n) ? 0 : 1;
    const matches = matchSkill(topic, catalogue)
      .filter((m) => !pluginId || m.pluginId === pluginId)
      .sort(
        (a, b) =>
          ownTopic(a.pluginId) - ownTopic(b.pluginId) || a.lessonIds.length - b.lessonIds.length,
      );
    const best = matches[0];
    if (!best) return null;
    const plugin = this.knownPlugin(best.pluginId);
    const single = best.lessonIds.length < plugin.lessons.length ? best.lessonIds[0] : undefined;
    const lesson = single ? plugin.lessons.find((l) => l.id === single) : undefined;
    return {
      pluginId: best.pluginId,
      lessonId: lesson?.id ?? null,
      name: lesson ? `${plugin.manifest.title} · ${lesson.title}` : plugin.manifest.title,
    };
  }

  /** A lesson by its ids, when the plugin has it. */
  lessonById(
    pluginId: string,
    lessonId: string,
  ): { pluginId: string; lessonId: string; name: string } | null {
    const plugin = catalogue.find((p) => p.manifest.id === pluginId);
    const lesson = plugin?.lessons.find((l) => l.id === lessonId);
    return plugin && lesson
      ? { pluginId, lessonId, name: `${plugin.manifest.title} · ${lesson.title}` }
      : null;
  }

  /** Installs a plugin unless it is installed already. */
  async ensureInstalled(userId: string, pluginId: string): Promise<void> {
    const installed = await this.installed(userId);
    if (installed === null || installed.some((p) => p.pluginId === pluginId)) return;
    await this.install(userId, pluginId);
  }

  /** The plugins this server knows: the built-in catalogue (a registry comes in phase 4). */
  knownPlugin(pluginId: string) {
    const plugin = catalogue.find((p) => p.manifest.id === pluginId);
    if (!plugin) throw Problems.notFound('Plugin');
    return plugin;
  }

  /**
   * The first install or removal turns "built-ins count as installed" into
   * real rows, so removing one built-in keeps the others.
   */
  private async ensureInstalledRows(userId: string) {
    const count = await this.prisma.userPlugin.count({ where: { userId } });
    if (count) return;
    await this.prisma.userPlugin.createMany({
      data: catalogue
        .filter((p) => defaultPluginIds.includes(p.manifest.id))
        .map((p) => ({
          userId,
          pluginId: p.manifest.id,
          version: p.manifest.version,
        })),
      skipDuplicates: true,
    });
  }
}
