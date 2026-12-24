import { Inject, Injectable, Logger, Optional } from '@nestjs/common';

import {
  assistantAgent,
  describeAIFailure,
  enforceNoCodeInProse,
  type AssistantAction,
  type JobFitOutput,
} from '@offerpath/ai';
import type { AppConfig } from '@offerpath/config';
import type { Prisma } from '@offerpath/database';

import { Problems } from '../../../common/http/problem-details.js';
import { APP_CONFIG } from '../../../infrastructure/config/config.module.js';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import { AI_PROVIDER, type OptionalAIProvider } from '../../ai/ai.tokens.js';
import { CalendarService } from '../../calendar/application/calendar.service.js';
import { InterviewPrepService } from '../../interview-prep/application/interview-prep.service.js';
import { NoUserAiError, UserAiRouter } from '../../ai/application/user-ai.router.js';
import { RoutinesService } from '../../routines/application/routines.service.js';
import { PlaygroundsService } from '../../playgrounds/application/playgrounds.service.js';
import { AISettingsService } from '../../settings/application/ai-settings.service.js';
import { HuntViewsService } from '../../sync/application/hunt-views.service.js';
import { localIso, sayWhen } from '../domain/local-time.js';

/** Where an action's result points, for the app to open. */
export interface ActionLink {
  page: string;
  id?: string;
}

export interface ActionResult {
  type: AssistantAction['type'];
  ok: boolean;
  /** What happened, in a sentence. */
  summary: string;
  link: ActionLink | null;
  /** OPEN_PAGE: the app goes there at once. */
  navigate: boolean;
}

export interface AssistantMessageView {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  actions: ActionResult[];
  createdAt: string;
}

export interface AskInput {
  message: string;
  /** The page the user is on, as the app names it. */
  page?: string | null;
  /** What that page shows; context only. */
  screen?: string | null;
}

/** The page name a Learn lesson registers with `useAssistantScreen`. */
export const LEARN_LESSON_PAGE = 'Learn lesson';

/** Past turns replayed to the model: enough for a thread, not a transcript. */
const HISTORY_TURNS = 12;
/** Messages the panel shows. */
const SHOWN = 60;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Interviews and preps this far ahead are in the context. */
const AHEAD_DAYS = 30;

/**
 * Offerpath's assistant (docs/assistant.md): one conversation per user,
 * from any page and the phone. Each message goes to the user's own Claude on
 * their desktop, or their own AI key when it is away, with what Offerpath knows (today's learning, interviews, preps)
 * and what the page shows; the reply may ask for actions from a fixed list,
 * which run here, each checked, and are reported under the reply.
 */
@Injectable()
export class AssistantService {
  private readonly logger = new Logger(AssistantService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: AISettingsService,
    private readonly routines: RoutinesService,
    private readonly calendar: CalendarService,
    private readonly preps: InterviewPrepService,
    private readonly hunt: HuntViewsService,
    private readonly router: UserAiRouter,
    @Inject(AI_PROVIDER) private readonly ai: OptionalAIProvider,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    // Learn's plugins, for START_LESSON (docs/learn.md).
    @Optional() private readonly playgrounds?: PlaygroundsService,
  ) {}

  private get zone(): string {
    return this.config.env.APP_TIMEZONE;
  }

  async messages(userId: string): Promise<AssistantMessageView[]> {
    const rows = await this.prisma.assistantMessage.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { role: 'asc' }],
      take: SHOWN,
    });
    return rows.reverse().map(toView);
  }

  async clear(userId: string): Promise<void> {
    await this.prisma.assistantMessage.deleteMany({ where: { userId } });
  }

  /** Answers one message, doing what it asks for; returns the question and the answer. */
  async ask(userId: string, input: AskInput): Promise<AssistantMessageView[]> {
    const message = input.message.trim();
    if (!message) throw Problems.validation({ message: ['Type a message.'] });
    const now = new Date();
    const [history, context, modelOverride] = await Promise.all([
      this.prisma.assistantMessage.findMany({
        where: { userId },
        orderBy: [{ createdAt: 'desc' }, { role: 'asc' }],
        take: HISTORY_TURNS,
      }),
      this.context(userId, now),
      this.settings.tutorModel(userId),
    ]);

    // The laptop's Claude first; the user's own AI key when it is away, so
    // studying on the phone works on the go (user decision, 2026-12-23).
    let reply;
    try {
      ({ result: reply } = await this.router.run(userId, (provider) =>
        assistantAgent.run(
          provider,
          {
            now: localIso(now, this.zone),
            timeZone: this.zone,
            context,
            page: input.page?.trim().slice(0, 80) || null,
            // Not stored: it describes a moment, not the conversation.
            screen: input.screen?.trim().slice(0, 6_000) || null,
            history: history.reverse().map((m) => ({
              role: m.role === 'assistant' ? ('assistant' as const) : ('user' as const),
              content: m.content,
            })),
            message,
          },
          // The pinned Claude model only means something to Claude.
          { userId, ...(modelOverride && provider === this.ai ? { modelOverride } : {}) },
        ),
      ));
    } catch (error) {
      if (error instanceof NoUserAiError) throw Problems.aiUnavailable(error.message);
      this.logger.warn(`Assistant failed for ${userId}: ${describeAIFailure(error)}`);
      // Thrown, not stored: "try later" is wrong for ever after in a transcript.
      throw Problems.aiUnavailable(describeAIFailure(error));
    }

    // On a Learn lesson the assistant teaches and never writes the learner's answer:
    // the tutor policy's guard applies to its reply too (docs/learn.md).
    if (input.page?.trim() === LEARN_LESSON_PAGE) {
      reply = { ...reply, reply: enforceNoCodeInProse('HINT', reply.reply).text };
    }

    const results: ActionResult[] = [];
    for (const action of reply.actions) results.push(await this.run(userId, action));

    const answeredAt = new Date();
    const [asked, answered] = await this.prisma.$transaction([
      // Stamped a millisecond apart: with one timestamp the two could come
      // back in either order, putting the reply above its question.
      this.prisma.assistantMessage.create({
        data: { userId, role: 'user', content: message, createdAt: answeredAt },
      }),
      this.prisma.assistantMessage.create({
        data: {
          userId,
          role: 'assistant',
          content: reply.reply,
          createdAt: new Date(answeredAt.getTime() + 1),
          actions: results as unknown as Prisma.InputJsonArray,
        },
      }),
    ]);
    return [toView(asked), toView(answered)];
  }

  /** Runs one action the model asked for; a bad one is reported, never thrown. */
  async run(userId: string, action: AssistantAction): Promise<ActionResult> {
    const result = (ok: boolean, summary: string, link: ActionLink | null = null) => ({
      type: action.type,
      ok,
      summary,
      link,
      navigate: false,
    });
    try {
      switch (action.type) {
        case 'ADD_TO_TODAY': {
          if (!action.topic && !action.lessonId) return result(false, 'No topic was given to add.');
          // A topic a Learn plugin lesson teaches goes on today's Learn card (docs/learn.md).
          const lesson = this.playgrounds
            ? action.pluginId && action.lessonId
              ? this.playgrounds.lessonById(action.pluginId, action.lessonId)
              : this.playgrounds.lessonFor(action.topic ?? '', action.pluginId)
            : null;
          if (this.playgrounds && lesson?.lessonId) {
            await this.playgrounds.ensureInstalled(userId, lesson.pluginId);
            const added = await this.playgrounds.pickForToday(
              userId,
              lesson.pluginId,
              lesson.lessonId,
            );
            return result(
              true,
              added
                ? `Added ${lesson.name} to today's Learn.`
                : `${lesson.name} is already on today's Learn.`,
              { page: 'learn-lesson', id: `${lesson.pluginId}/${lesson.lessonId}` },
            );
          }
          if (!action.topic) return result(false, 'No topic was given to add.');
          const { item, added } = await this.routines.addTopic(userId, {
            topic: action.topic,
            minutes: action.minutes,
            note: action.note ?? null,
          });
          return result(
            true,
            added
              ? `Added "${item.title}" to today's learning (${item.minutes} min).`
              : `"${item.title}" is already on today's learning.`,
            { page: 'today' },
          );
        }
        case 'ADD_EVENT': {
          const startsAt = action.startsAt ? new Date(action.startsAt) : null;
          if (!action.title || !startsAt || Number.isNaN(startsAt.getTime())) {
            return result(false, 'The event needs a title and a date and time.');
          }
          const endsAt = action.endsAt ? new Date(action.endsAt) : null;
          const event = await this.calendar.createEvent(userId, {
            title: action.title,
            startsAt: startsAt.toISOString(),
            endsAt: endsAt && !Number.isNaN(endsAt.getTime()) ? endsAt.toISOString() : null,
            notes: action.note ?? null,
            remindMinutesBefore: action.remindMinutesBefore ?? null,
            kind: 'EVENT',
          });
          return result(
            true,
            `Added "${event.title}" to your calendar, ${sayWhen(startsAt, this.zone)}.`,
            { page: 'calendar' },
          );
        }
        case 'ADD_PREP_QUESTION': {
          if (!action.prepId || !action.question) {
            return result(false, 'Which prep, and which question, was not clear.');
          }
          await this.preps.addQuestion(userId, action.prepId, {
            topic: action.topic ?? '',
            question: action.question,
            keyPoints: action.keyPoints ?? [],
          });
          const prep = await this.preps.get(userId, action.prepId);
          return result(
            true,
            `Added a practice question to your ${prep.company ?? prep.role ?? 'interview'} prep.`,
            { page: 'interview-prep', id: action.prepId },
          );
        }
        case 'START_LESSON': {
          const topic = action.topic ?? action.lessonId ?? '';
          const target =
            this.playgrounds &&
            (action.pluginId && action.lessonId
              ? this.playgrounds.lessonById(action.pluginId, action.lessonId)
              : this.playgrounds.lessonFor(topic, action.pluginId));
          if (!this.playgrounds || !target) {
            return result(false, `No Learn plugin teaches "${topic || 'that'}" yet.`);
          }
          await this.playgrounds.ensureInstalled(userId, target.pluginId);
          return {
            ...result(true, `Opened ${target.name} in Learn.`, {
              page: 'learn-lesson',
              id: target.lessonId ? `${target.pluginId}/${target.lessonId}` : target.pluginId,
            }),
            navigate: true,
          };
        }
        case 'OPEN_PAGE': {
          if (!action.page) return result(false, 'Which page to open was not clear.');
          return {
            ...result(true, `Opened ${action.page.replace('-', ' ')}.`, {
              page: action.page,
              ...(action.id ? { id: action.id } : {}),
            }),
            navigate: true,
          };
        }
      }
    } catch (error) {
      const detail =
        error instanceof Error && 'getResponse' in error
          ? String((error as { getResponse(): { detail?: string } }).getResponse().detail ?? '')
          : '';
      this.logger.warn(`Assistant action ${action.type} failed for ${userId}: ${String(error)}`);
      return result(false, detail || 'That could not be done.');
    }
  }

  /** What Offerpath knows, as short lines for the model. */
  private async context(userId: string, now: Date): Promise<string[]> {
    const lines: string[] = [];
    const until = new Date(now.getTime() + AHEAD_DAYS * DAY_MS);
    const [routine, interviews, preps, goal] = await Promise.all([
      this.routines.today(userId).catch(() => null),
      this.hunt.interviewsBetween(userId, now, until).catch(() => []),
      this.prisma.interviewPrep.findMany({
        where: { userId, scheduledAt: { gte: new Date(now.getTime() - DAY_MS), lte: until } },
        orderBy: { scheduledAt: 'asc' },
        select: {
          id: true,
          company: true,
          role: true,
          scheduledAt: true,
          status: true,
          fit: true,
          _count: { select: { questions: true } },
        },
      }),
      this.prisma.goal.findUnique({ where: { userId }, select: { targetRoles: true } }),
    ]);

    if (goal?.targetRoles.length) lines.push(`Target roles: ${goal.targetRoles.join(', ')}`);
    if (routine) {
      const items = routine.items.map(
        (i) => `${i.title} (${i.minutes} min, ${i.status === 'DONE' ? 'done' : 'to do'})`,
      );
      lines.push(
        items.length > 0
          ? `Today's learning: ${items.join('; ')}`
          : "Today's learning: nothing planned yet",
      );
    }
    for (const i of interviews) {
      const round =
        typeof i.interview.round === 'string' && i.interview.round
          ? i.interview.round
          : 'Interview';
      lines.push(
        `Interview: ${round} at ${i.company || 'a company'} for ${i.title || 'a role'}, ${sayWhen(new Date(String(i.interview.scheduledAt)), this.zone)}`,
      );
    }
    for (const p of preps) {
      const fit = p.fit as JobFitOutput | null;
      lines.push(
        `Interview prep (prepId ${p.id}): ${[p.role, p.company].filter(Boolean).join(' at ') || 'an interview'}, ${sayWhen(p.scheduledAt, this.zone)}, ${p._count.questions} practice questions` +
          (fit ? `; missing per the job description: ${fit.skillsMissing}` : ''),
      );
    }
    if (interviews.length === 0 && preps.length === 0) lines.push('No interviews coming up.');
    return lines;
  }
}

function toView(row: {
  id: string;
  role: string;
  content: string;
  actions: Prisma.JsonValue | null;
  createdAt: Date;
}): AssistantMessageView {
  return {
    id: row.id,
    role: row.role === 'assistant' ? 'assistant' : 'user',
    content: row.content,
    actions: Array.isArray(row.actions) ? (row.actions as unknown as ActionResult[]) : [],
    createdAt: row.createdAt.toISOString(),
  };
}
