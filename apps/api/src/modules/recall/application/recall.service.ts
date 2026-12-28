import { Injectable } from '@nestjs/common';

import { Problems } from '../../../common/http/problem-details.js';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import { ReviewQueueService } from '../../playgrounds/application/review-queue.service.js';
import { SkillsService } from '../../skills/application/skills.service.js';

export interface RecallPromptView {
  id: string;
  conceptId: string;
  conceptName: string;
  technologyName: string;
  prompt: string;
  options: string[];
  /** Never includes the answer. The client cannot mark its own homework. */
}

export interface RecallAnswerResult {
  correct: boolean;
  correctIndex: number;
  explanation: string;
  /** When the concept will next come round. */
  nextDueAt: string;
}

/**
 * The old Recall prompts, now cards in the one Review queue (docs/learn.md
 * "The Review queue"). The separate schedule (`review_schedules`) is no
 * longer read or written here: the queue moved each concept in once, with
 * one multiple-choice question copied onto its card. These two endpoints
 * stay for the phone's Recall tab until plan phase 8 removes it.
 */
@Injectable()
export class RecallService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly skills: SkillsService,
    private readonly queue: ReviewQueueService,
  ) {}

  /** Recall cards that are due, most overdue first; or one concept's questions. */
  async due(userId: string, limit = 3, conceptId?: string): Promise<RecallPromptView[]> {
    // A routine RECALL item asks for one concept's questions specifically.
    if (conceptId) return this.forConcept(conceptId, limit);
    const cards = await this.queue.recallDue(userId, limit * 3);
    const out: RecallPromptView[] = [];
    for (const c of cards) {
      const card = c.card as (typeof c.card & { questionId?: string; conceptId?: string }) | null;
      if (!card?.questionId || !card.options?.length) continue;
      out.push({
        id: card.questionId,
        conceptId: card.conceptId ?? c.stepId,
        conceptName: card.title,
        technologyName: card.sourceLabel.replace(/^From Recall · /, ''),
        prompt: card.prompt,
        options: card.options,
      });
      if (out.length >= limit) break;
    }
    return out;
  }

  /**
   * Every question on one concept, up to `limit`, with no scheduling
   * filter: the user chose this concept by opening the item.
   */
  private async forConcept(conceptId: string, limit: number): Promise<RecallPromptView[]> {
    const questions = await this.prisma.conceptQuestion.findMany({
      where: { conceptId, kind: 'MCQ', archivedAt: null },
      orderBy: { difficulty: 'asc' },
      take: limit,
      include: {
        concept: {
          select: { id: true, name: true, technology: { select: { name: true } } },
        },
      },
    });

    return questions.map((question) => ({
      id: question.id,
      conceptId: question.conceptId,
      conceptName: question.concept.name,
      technologyName: question.concept.technology.name,
      prompt: question.prompt,
      options: question.options,
    }));
  }

  async answer(
    userId: string,
    questionId: string,
    selectedIndex: number,
  ): Promise<RecallAnswerResult> {
    const question = await this.prisma.conceptQuestion.findUnique({
      where: { id: questionId },
      include: {
        concept: { select: { name: true, technology: { select: { name: true } } } },
      },
    });

    if (!question) throw Problems.notFound('Question');
    // A written question has no options, so an index into them means
    // nothing — and defaulting to correctIndex 0 would mark it right.
    if (question.kind !== 'MCQ') {
      throw Problems.badRequest('That question is answered in writing, not by picking an option.');
    }

    const correct = selectedIndex === question.correctIndex;
    // The concept's card in the Review queue, spaced with the same SM-2.
    const nextDueAt = await this.queue.recordRecall(
      userId,
      {
        id: question.id,
        conceptId: question.conceptId,
        prompt: question.prompt,
        options: question.options,
        correctIndex: question.correctIndex,
        explanation: question.explanation,
        conceptName: question.concept.name,
        technologyName: question.concept.technology.name,
      },
      correct,
    );

    // A wrong answer schedules, it does not punish. The evidence is real but
    // one question is weak evidence, so the learning rate is low.
    await this.skills.applyEvidence({
      userId,
      conceptId: question.conceptId,
      cause: 'REVIEW',
      note: correct ? 'Recall prompt answered correctly' : 'Recall prompt missed',
      learningRate: 0.15,
      evidence: {
        recallStrength: correct ? 1 : 0,
        retention: correct ? 1 : 0,
      },
    });

    return {
      correct,
      correctIndex: question.correctIndex,
      explanation: question.explanation,
      nextDueAt: nextDueAt.toISOString(),
    };
  }
}
