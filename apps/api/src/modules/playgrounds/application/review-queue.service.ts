import { Injectable } from '@nestjs/common';
import { enforceNoCodeInProse } from '@offerpath/ai';
import {
  firstReview,
  gradeCard,
  gradeChoice,
  LOW_ANSWER_SCORE,
  queueView,
  sourceKey,
  sourceOf,
  type ReviewCardContent,
  type ReviewCardView,
  type ReviewGradeChoice,
  type ReviewLink,
  type ReviewQueueView,
  type ReviewSource,
} from '@offerpath/playgrounds';
import type { Prisma } from '@offerpath/database';

import { Problems } from '../../../common/http/problem-details.js';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';

/** An interview stays "upcoming" until a few hours after it started. */
const UPCOMING_GRACE_MS = 3 * 3_600_000;
/** The queue sends at most this many cards. */
const QUEUE_LIMIT = 300;

type CardSource = Exclude<ReviewSource, 'plugin'>;

/** A card from anywhere but a plugin step (`POST /review/cards`, the prep, mocks…). */
export interface NewCard {
  source: CardSource;
  /** The source's own id for it: the same mistake is one card. */
  refId: string;
  reason?: string;
  title?: string | null;
  prompt: string;
  answer?: string | null;
  said?: string | null;
  note?: string | null;
  sourceLabel?: string | null;
  prepId?: string | null;
  link?: ReviewLink | null;
}

export interface GradeReply {
  card: ReviewCardView | null;
  /** Reviewed cleanly often enough: it left the queue. */
  graduated: boolean;
  /** When it comes back; null once graduated. */
  nextDueAt: string | null;
  /** Recall cards with choices: whether the choice was right, and which was. */
  correct?: boolean;
  correctIndex?: number;
}

interface Row {
  id: string;
  userId: string;
  pluginId: string;
  stepId: string;
  source: string;
  reason: string;
  card: unknown;
  prepId: string | null;
  variant: unknown;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  lapses: number;
  dueAt: Date;
  createdAt: Date;
}

/** AI-written text on a card goes through the tutor policy's prose guard (no code). */
const guard = (text: string | null | undefined): string | null => {
  const t = text?.trim();
  if (!t) return null;
  const out = enforceNoCodeInProse('HINT', t).text.trim();
  return out || null;
};

const clip = (text: string | null | undefined, max: number): string | null => {
  const t = text?.trim();
  if (!t) return null;
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};

/** A short title from a question: its first clause, about 60 characters. */
export function shortTitle(text: string): string {
  const first = text.trim().split(/(?<=[.?!])\s/)[0] ?? text;
  return clip(first.replace(/[?.!]+$/, ''), 64) ?? 'Review';
}

export function cardView(r: Row): ReviewCardView {
  return {
    id: r.id,
    source: sourceOf(r.pluginId, r.source),
    pluginId: r.pluginId,
    stepId: r.stepId,
    reason: r.reason,
    dueAt: r.dueAt.toISOString(),
    easeFactor: r.easeFactor,
    repetitions: r.repetitions,
    intervalDays: r.intervalDays,
    lapses: r.lapses,
    hasVariant: r.variant !== null && r.variant !== undefined,
    card: (r.card as ReviewCardContent | null) ?? null,
    createdAt: r.createdAt.toISOString(),
  };
}

const interviewName = (prep: { company: string | null; role: string | null } | null) =>
  prep ? (prep.company ?? prep.role ?? null) : null;

/**
 * One Review queue for every mistake (docs/learn.md "The Review queue"):
 * plugin steps that were hard, low prep answers, weak mock interview
 * answers, explain-it-back gaps, weak practice answers and the old Recall
 * flashcards, all in `review_items`, all spaced with the same SM-2 code.
 */
@Injectable()
export class ReviewQueueService {
  constructor(private readonly prisma: PrismaService) {}

  /** Every card, due first, an upcoming interview's first among them. */
  async queue(userId: string, now = new Date()): Promise<ReviewQueueView> {
    await this.moveRecall(userId, now);
    const [rows, preps] = await Promise.all([
      this.prisma.reviewItem.findMany({
        where: { userId },
        orderBy: { dueAt: 'asc' },
        take: QUEUE_LIMIT,
      }),
      this.prisma.interviewPrep.findMany({
        where: { userId, scheduledAt: { gt: new Date(now.getTime() - UPCOMING_GRACE_MS) } },
        select: { id: true },
      }),
    ]);
    return queueView(
      (rows as Row[]).map(cardView),
      preps.map((p) => p.id),
      now,
    );
  }

  /**
   * Adds a card, or refreshes the content of the one there for the same
   * mistake (keeping its schedule). Returns whether it was new.
   */
  async add(
    userId: string,
    input: NewCard,
    now = new Date(),
  ): Promise<{ card: ReviewCardView; added: boolean }> {
    const pluginId = sourceKey(input.source);
    const stepId = input.refId.slice(0, 200);
    const prompt = guard(input.prompt);
    if (!prompt) throw Problems.validation({ prompt: ['A card needs a question.'] });
    const card: ReviewCardContent = {
      title: clip(guard(input.title) ?? shortTitle(prompt), 80)!,
      prompt: clip(prompt, 1200)!,
      answer: clip(guard(input.answer), 2000),
      said: clip(input.said, 600),
      note: clip(guard(input.note), 800),
      sourceLabel: clip(input.sourceLabel, 80) ?? defaultLabel(input.source),
      prepId: input.prepId ?? null,
      link: input.link ?? null,
    };
    const where = { userId_pluginId_stepId: { userId, pluginId, stepId } };
    const existing = await this.prisma.reviewItem.findUnique({ where });
    if (existing) {
      const row = await this.prisma.reviewItem.update({
        where,
        data: { card: card as unknown as Prisma.InputJsonObject, prepId: card.prepId ?? null },
      });
      return { card: cardView(row as Row), added: false };
    }
    const first = firstReview(now);
    const row = await this.prisma.reviewItem.create({
      data: {
        userId,
        pluginId,
        stepId,
        source: input.source,
        reason: input.reason ?? 'LOW_SCORE',
        card: card as unknown as Prisma.InputJsonObject,
        prepId: card.prepId ?? null,
        easeFactor: first.easeFactor,
        intervalDays: first.intervalDays,
        repetitions: first.repetitions,
        lapses: first.lapses,
        dueAt: first.dueAt,
      },
    });
    return { card: cardView(row as Row), added: true };
  }

  /**
   * The user's grade after "Show the answer" (or a choice on a recall card):
   * SM-2 moves the card, or takes it out after clean reviews. Plugin steps
   * are graded by passing the step again, not here.
   */
  async grade(
    userId: string,
    id: string,
    input: { grade?: ReviewGradeChoice; choice?: number },
    now = new Date(),
  ): Promise<GradeReply> {
    const row = (await this.prisma.reviewItem.findFirst({ where: { id, userId } })) as Row | null;
    if (!row) throw Problems.notFound('Review card');
    const view = cardView(row);
    if (view.source === 'plugin')
      throw Problems.conflict('A lesson step is reviewed by passing it again: open the step.');
    let choice = input.grade;
    let correct: boolean | undefined;
    if (input.choice !== undefined) {
      choice = gradeChoice(view.card, input.choice);
      correct = choice === 'got-it';
    }
    if (!choice) throw Problems.validation({ grade: ['Missed, Almost or Got it.'] });
    const reply = await this.schedule(row, choice, now);
    return {
      ...reply,
      ...(correct !== undefined
        ? { correct, correctIndex: view.card?.correctIndex ?? undefined }
        : {}),
    };
  }

  private async schedule(row: Row, choice: ReviewGradeChoice, now: Date): Promise<GradeReply> {
    const next = gradeCard(row, choice, now);
    if (next.graduated) {
      await this.prisma.reviewItem.delete({ where: { id: row.id } });
      return { card: null, graduated: true, nextDueAt: null };
    }
    const updated = await this.prisma.reviewItem.update({
      where: { id: row.id },
      data: {
        easeFactor: next.easeFactor,
        intervalDays: next.intervalDays,
        repetitions: next.repetitions,
        lapses: next.lapses,
        dueAt: next.dueAt,
        lastReviewedAt: now,
      },
    });
    return {
      card: cardView(updated as Row),
      graduated: false,
      nextDueAt: next.dueAt.toISOString(),
    };
  }

  /** Takes a card out of the queue ("I don't need this"). */
  async remove(userId: string, id: string): Promise<void> {
    const { count } = await this.prisma.reviewItem.deleteMany({ where: { id, userId } });
    if (!count) throw Problems.notFound('Review card');
  }

  // -- Sources ------------------------------------------------------------------

  /**
   * A graded prep practice answer: a low score makes a card; a good answer
   * to a question whose card is due counts as reviewing it.
   */
  async fromPrepAnswer(
    userId: string,
    prep: { id: string; company: string | null; role: string | null },
    question: { id: string; topic: string; question: string; keyPoints: string[] },
    answer: string,
    grade: { score: number; missed: string[]; improvedAnswer?: string | null },
    now = new Date(),
  ): Promise<void> {
    if (grade.score < LOW_ANSWER_SCORE) {
      const name = interviewName(prep);
      await this.add(
        userId,
        {
          source: 'prep',
          refId: question.id,
          reason: 'LOW_SCORE',
          title: question.topic ? `${question.topic}: ${shortTitle(question.question)}` : null,
          prompt: question.question,
          answer: grade.improvedAnswer || question.keyPoints.map((p) => `- ${p}`).join('\n'),
          said: answer,
          note: grade.missed.length ? `You missed: ${grade.missed.join('; ')}.` : null,
          sourceLabel: `From the prep${name ? ` · ${name}` : ''} · ${grade.score}/10`,
          prepId: prep.id,
          link: { kind: 'prep-question', prepId: prep.id, questionId: question.id },
        },
        now,
      );
      return;
    }
    await this.passIfDue(userId, sourceKey('prep'), question.id, now);
  }

  /** A mock interview's report: every weak answer becomes a card. */
  async fromMockReport(
    userId: string,
    interview: {
      id: string;
      prep: { id: string; company: string | null; role: string | null } | null;
    },
    questions: {
      turnOrder: number;
      question: string;
      answerSummary: string;
      score: number;
      couldBeBetter: string;
      strongerAnswer: string;
    }[],
    now = new Date(),
  ): Promise<number> {
    const name = interviewName(interview.prep);
    let added = 0;
    for (const q of questions) {
      if (q.score >= LOW_ANSWER_SCORE) continue;
      const { added: isNew } = await this.add(
        userId,
        {
          source: 'mock',
          refId: `${interview.id}:${q.turnOrder}`,
          reason: 'CORRECTION',
          prompt: q.question,
          answer: q.strongerAnswer,
          said: q.answerSummary,
          note: q.couldBeBetter,
          sourceLabel: `From your mock${name ? ` · ${name}` : ''} · ${q.score}/10`,
          prepId: interview.prep?.id ?? null,
          link: { kind: 'mock', interviewId: interview.id },
        },
        now,
      );
      if (isNew) added++;
    }
    return added;
  }

  /** "Practise saying it" that went badly: a card to say it again. */
  async fromSayIt(
    userId: string,
    step: { pluginId: string; stepId: string; title: string },
    input: { question: string; answer: string },
    grade: { score: number; missed: string[]; strongerAnswer?: string | null },
    now = new Date(),
  ): Promise<boolean> {
    if (grade.score >= LOW_ANSWER_SCORE) return false;
    const [lessonId, stepId] = step.stepId.split('/');
    const { added } = await this.add(
      userId,
      {
        source: 'explain',
        refId: `${step.pluginId}/${step.stepId}`,
        reason: 'GAP',
        title: step.title,
        prompt: input.question,
        answer: grade.strongerAnswer ?? null,
        said: input.answer,
        note: grade.missed.length ? `Say also: ${grade.missed.join('; ')}.` : null,
        sourceLabel: `From explain it back · ${grade.score}/10`,
        link:
          lessonId && stepId ? { kind: 'step', pluginId: step.pluginId, lessonId, stepId } : null,
      },
      now,
    );
    return added;
  }

  /** A good retry somewhere else counts as reviewing the card, when it is due. */
  private async passIfDue(userId: string, pluginId: string, stepId: string, now: Date) {
    const where = { userId_pluginId_stepId: { userId, pluginId, stepId } };
    const row = (await this.prisma.reviewItem.findUnique({ where })) as Row | null;
    if (!row || row.dueAt > now) return;
    await this.schedule(row, 'got-it', now);
  }

  // -- The old Recall flashcards --------------------------------------------------

  /**
   * Moves the old Recall schedules (classic Learn's concepts) into the
   * queue: the first time for every concept, later only the ones the
   * classic exercises scheduled since. A concept with a card already keeps
   * it (and its own schedule). Each card carries one multiple-choice
   * question, copied, so it does not depend on classic Learn's tables.
   */
  async moveRecall(userId: string, now = new Date()): Promise<number> {
    const prefs = await this.prisma.userPreferences.findUnique({
      where: { userId },
      select: { recallMovedAt: true },
    });
    const since = prefs?.recallMovedAt ?? null;
    const schedules = await this.prisma.reviewSchedule.findMany({
      where: { userId, ...(since ? { updatedAt: { gt: since } } : {}) },
      select: {
        conceptId: true,
        easeFactor: true,
        intervalDays: true,
        repetitions: true,
        lapses: true,
        dueAt: true,
        lastReviewedAt: true,
        frozenAt: true,
      },
    });
    let moved = 0;
    if (schedules.length) {
      const conceptIds = schedules.map((s) => s.conceptId);
      const [have, questions, concepts] = await Promise.all([
        this.prisma.reviewItem.findMany({
          where: { userId, pluginId: sourceKey('recall'), stepId: { in: conceptIds } },
          select: { stepId: true },
        }),
        this.prisma.conceptQuestion.findMany({
          where: { conceptId: { in: conceptIds }, kind: 'MCQ', archivedAt: null },
          orderBy: { difficulty: 'asc' },
          select: {
            id: true,
            conceptId: true,
            prompt: true,
            options: true,
            correctIndex: true,
            explanation: true,
          },
        }),
        this.prisma.concept.findMany({
          where: { id: { in: conceptIds } },
          select: { id: true, name: true, technology: { select: { name: true } } },
        }),
      ]);
      const done = new Set(have.map((h) => h.stepId));
      for (const s of schedules) {
        if (done.has(s.conceptId)) continue;
        const concept = concepts.find((c) => c.id === s.conceptId);
        if (!concept) continue;
        const q = questions.find((x) => x.conceptId === s.conceptId);
        const card: ReviewCardContent & { questionId?: string; conceptId: string } = {
          title: concept.name,
          prompt: q
            ? (guard(q.prompt) ?? q.prompt)
            : `What is ${concept.name}, and when would you use it?`,
          options: q ? q.options : null,
          correctIndex: q ? q.correctIndex : null,
          explanation: q ? guard(q.explanation) : null,
          sourceLabel: `From Recall · ${concept.technology.name}`,
          link: null,
          conceptId: concept.id,
          ...(q ? { questionId: q.id } : {}),
        };
        await this.prisma.reviewItem.create({
          data: {
            userId,
            pluginId: sourceKey('recall'),
            stepId: s.conceptId,
            source: 'recall',
            reason: 'RECALL',
            card: card as unknown as Prisma.InputJsonObject,
            easeFactor: s.easeFactor,
            intervalDays: s.intervalDays,
            repetitions: s.repetitions,
            lapses: s.lapses,
            // A paused technology's schedule was frozen: it comes back now.
            dueAt: s.frozenAt ? now : s.dueAt,
            lastReviewedAt: s.lastReviewedAt,
          },
        });
        done.add(s.conceptId);
        moved++;
      }
    }
    await this.prisma.userPreferences.upsert({
      where: { userId },
      create: { userId, recallMovedAt: now },
      update: { recallMovedAt: now },
    });
    return moved;
  }

  /** The recall cards due now (the old `/recall/due`, which the phone still calls). */
  async recallDue(userId: string, limit: number, now = new Date()): Promise<ReviewCardView[]> {
    await this.moveRecall(userId, now);
    const rows = await this.prisma.reviewItem.findMany({
      where: { userId, source: 'recall', dueAt: { lte: now } },
      orderBy: { dueAt: 'asc' },
      take: limit,
    });
    return (rows as Row[]).map(cardView);
  }

  /**
   * An answer to a concept's question (the old `/recall/answer`): it grades
   * the concept's card, making one when the concept has none yet.
   */
  async recordRecall(
    userId: string,
    question: {
      id: string;
      conceptId: string;
      prompt: string;
      options: string[];
      correctIndex: number;
      explanation: string;
      conceptName: string;
      technologyName: string;
    },
    correct: boolean,
    now = new Date(),
  ): Promise<Date> {
    await this.moveRecall(userId, now);
    const where = {
      userId_pluginId_stepId: { userId, pluginId: sourceKey('recall'), stepId: question.conceptId },
    };
    let row = (await this.prisma.reviewItem.findUnique({ where })) as Row | null;
    if (!row) {
      const first = firstReview(now);
      const card = {
        title: question.conceptName,
        prompt: guard(question.prompt) ?? question.prompt,
        options: question.options,
        correctIndex: question.correctIndex,
        explanation: guard(question.explanation),
        sourceLabel: `From Recall · ${question.technologyName}`,
        link: null,
        conceptId: question.conceptId,
        questionId: question.id,
      };
      row = (await this.prisma.reviewItem.create({
        data: {
          userId,
          pluginId: sourceKey('recall'),
          stepId: question.conceptId,
          source: 'recall',
          reason: 'RECALL',
          card: card as unknown as Prisma.InputJsonObject,
          easeFactor: first.easeFactor,
          intervalDays: first.intervalDays,
          repetitions: first.repetitions,
          lapses: first.lapses,
          dueAt: first.dueAt,
        },
      })) as Row;
    }
    const reply = await this.schedule(row, correct ? 'got-it' : 'missed', now);
    return reply.nextDueAt ? new Date(reply.nextDueAt) : now;
  }
}

function defaultLabel(source: CardSource): string {
  switch (source) {
    case 'prep':
      return 'From the prep';
    case 'mock':
      return 'From a mock interview';
    case 'explain':
      return 'From explain it back';
    case 'practice':
      return 'From practice';
    case 'recall':
      return 'From Recall';
  }
}
