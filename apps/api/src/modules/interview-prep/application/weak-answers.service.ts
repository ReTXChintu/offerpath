import { Injectable, Logger, Optional } from '@nestjs/common';
import { catalogue } from '@offerpath/plugins';

import { PlaygroundsService } from '../../playgrounds/application/playgrounds.service.js';
import { reviewStepOf, weakAnswers, type GradedAnswer } from '../domain/weak-answers.js';

/** What went to Review: the lesson's name, per weak answer that matched one. */
export interface SentToReview {
  pluginId: string;
  stepId: string;
  name: string;
}

/**
 * Sends weak interview answers to Learn's Review through its existing API
 * (`PlaygroundsService.addReview`, reason `EXPLAIN_LOW`: an explanation that
 * scored low, as explain-back does). Each weak answer's topic is matched to
 * the plugin lesson that teaches it (`lessonFor`, as "Read in depth" does);
 * its plugin is installed if needed, so the step shows in Review. Never
 * throws: grading never fails because of Review.
 */
@Injectable()
export class WeakAnswersService {
  private readonly logger = new Logger(WeakAnswersService.name);

  constructor(@Optional() private readonly playgrounds?: PlaygroundsService) {}

  async send(userId: string, answers: readonly GradedAnswer[]): Promise<SentToReview[]> {
    const playgrounds = this.playgrounds;
    if (!playgrounds) return [];
    const sent: SentToReview[] = [];
    const seen = new Set<string>();
    for (const answer of weakAnswers(answers)) {
      try {
        const target =
          (answer.topic ? playgrounds.lessonFor(answer.topic) : null) ??
          playgrounds.lessonFor(answer.question);
        if (!target) continue;
        const plugin = catalogue.find((p) => p.manifest.id === target.pluginId);
        const lesson = target.lessonId
          ? plugin?.lessons.find((l) => l.id === target.lessonId)
          : plugin?.lessons[0];
        const stepId = lesson ? reviewStepOf(lesson.steps) : null;
        if (!stepId) continue;
        const key = `${target.pluginId}/${stepId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        await playgrounds.ensureInstalled(userId, target.pluginId);
        await playgrounds.addReview(userId, target.pluginId, stepId, 'EXPLAIN_LOW');
        sent.push({ pluginId: target.pluginId, stepId, name: target.name });
      } catch (error) {
        this.logger.warn(`Weak answer not sent to Review: ${String(error)}`);
      }
    }
    return sent;
  }
}
