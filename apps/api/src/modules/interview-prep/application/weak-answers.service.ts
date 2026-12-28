import { Injectable, Logger, Optional } from '@nestjs/common';
import type { ReviewLink, ReviewLessonLink } from '@offerpath/playgrounds';
import { catalogue } from '@offerpath/plugins';

import { PlaygroundsService } from '../../playgrounds/application/playgrounds.service.js';
import { ReviewQueueService } from '../../playgrounds/application/review-queue.service.js';
import { reviewStepOf, weakAnswers, type GradedAnswer } from '../domain/weak-answers.js';

/** A graded interview answer: where it came from, and what a card needs. */
export interface InterviewAnswer extends GradedAnswer {
  /** prep: a prep question; mock: a mock interview; practice: a practice call or room. */
  source: 'prep' | 'mock' | 'practice';
  /** The source's own id for this answer (one card per answer, however often it is graded). */
  refId: string;
  /** What the user said. */
  said?: string | null;
  /** The stronger answer, in prose. */
  better?: string | null;
  /** What was missed or could be better. */
  note?: string | null;
  /** "From the prep · Gravity" (the score is added). */
  label: string;
  prepId?: string | null;
  link?: ReviewLink | null;
}

/** What went to Review for one weak answer. */
export interface SentToReview {
  cardId: string;
  /** The card's title, or the plugin lesson that teaches it. */
  name: string;
  /** The plugin lesson step that teaches the topic, when a plugin does. */
  pluginId: string | null;
  stepId: string | null;
}

/**
 * Weak interview answers go to Learn's one Review queue (docs/learn.md "The
 * Review queue"): every way to practise (prep questions, mock interviews,
 * practice calls and practice rooms) sends its graded answers here, and an
 * answer under 6 becomes a card of its own (`@prep`, `@mock`, `@practice`):
 * the question, the stronger answer, what was said, the note. When a plugin
 * lesson teaches the topic (`lessonFor`, as "Read in depth" does), the card
 * also links to that lesson's step, so the user can practise it hands-on.
 * A good answer to a question whose card is due counts as reviewing it.
 * This is the only path from interview answers to Review. Never throws:
 * grading never fails because of Review.
 */
@Injectable()
export class WeakAnswersService {
  private readonly logger = new Logger(WeakAnswersService.name);

  constructor(
    @Optional() private readonly queue?: ReviewQueueService,
    @Optional() private readonly playgrounds?: PlaygroundsService,
  ) {}

  async send(
    userId: string,
    answers: readonly InterviewAnswer[],
    now = new Date(),
  ): Promise<SentToReview[]> {
    const queue = this.queue;
    if (!queue) return [];
    const sent: SentToReview[] = [];
    const weak = new Set(weakAnswers(answers));
    for (const answer of answers) {
      try {
        if (!weak.has(answer)) {
          if (answer.score !== null)
            await queue.reviewedAgain(userId, answer.source, answer.refId, now);
          continue;
        }
        const lesson = this.lessonOf(answer);
        const { card } = await queue.add(
          userId,
          {
            source: answer.source,
            refId: answer.refId,
            reason: answer.source === 'mock' ? 'CORRECTION' : 'LOW_SCORE',
            title: answer.topic ? answer.topic : null,
            prompt: answer.question,
            answer: answer.better ?? null,
            said: answer.said ?? null,
            note: answer.note ?? null,
            sourceLabel: `${answer.label} · ${answer.score}/10`,
            prepId: answer.prepId ?? null,
            link: answer.link ?? null,
            lesson,
          },
          now,
        );
        sent.push({
          cardId: card.id,
          name: lesson?.name ?? card.card?.title ?? answer.question,
          pluginId: lesson?.pluginId ?? null,
          stepId: lesson ? `${lesson.lessonId}/${lesson.stepId}` : null,
        });
      } catch (error) {
        this.logger.warn(`Weak answer not sent to Review: ${String(error)}`);
      }
    }
    return sent;
  }

  /** The plugin lesson step that teaches the answer's topic, if a plugin does. */
  private lessonOf(answer: GradedAnswer): ReviewLessonLink | null {
    const playgrounds = this.playgrounds;
    if (!playgrounds) return null;
    const target =
      (answer.topic ? playgrounds.lessonFor(answer.topic) : null) ??
      playgrounds.lessonFor(answer.question);
    if (!target) return null;
    const plugin = catalogue.find((p) => p.manifest.id === target.pluginId);
    const lesson = target.lessonId
      ? plugin?.lessons.find((l) => l.id === target.lessonId)
      : plugin?.lessons[0];
    const key = lesson ? reviewStepOf(lesson.steps) : null;
    if (!lesson || !key) return null;
    const [lessonId, stepId] = key.split('/');
    if (!lessonId || !stepId) return null;
    return { pluginId: target.pluginId, lessonId, stepId, name: target.name };
  }
}
