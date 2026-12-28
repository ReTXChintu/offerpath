import { catalogue } from '@offerpath/plugins';

import type { PlaygroundsService } from '../../playgrounds/application/playgrounds.service.js';
import { reviewStepOf, WEAK_ANSWER_SCORE, weakAnswers } from '../domain/weak-answers.js';

import { WeakAnswersService } from './weak-answers.service.js';

function setup(match: (topic: string) => { pluginId: string; lessonId: string | null } | null) {
  const added: { pluginId: string; stepId: string; reason: string }[] = [];
  const installed: string[] = [];
  const playgrounds = {
    lessonFor: (topic: string) => {
      const m = match(topic);
      return m ? { ...m, name: `Lesson for ${topic}` } : null;
    },
    ensureInstalled: async (_userId: string, pluginId: string) => {
      installed.push(pluginId);
    },
    addReview: async (_userId: string, pluginId: string, stepId: string, reason: string) => {
      added.push({ pluginId, stepId, reason });
      return true;
    },
  } as unknown as PlaygroundsService;
  return { service: new WeakAnswersService(playgrounds), added, installed };
}

describe('weak answers go to Review', () => {
  const sql = catalogue.find((p) => p.manifest.id === 'sql')!;

  it('only answers graded under 6', () => {
    expect(WEAK_ANSWER_SCORE).toBe(6);
    const out = weakAnswers([
      { topic: 'a', question: 'q1', score: 5.9 },
      { topic: 'b', question: 'q2', score: 6 },
      { topic: 'c', question: 'q3', score: null },
      { topic: 'd', question: 'q4', score: 2 },
    ]);
    expect(out.map((a) => a.topic)).toEqual(['a', 'd']);
  });

  it("picks a lesson's explain step, else its first step", () => {
    expect(
      reviewStepOf([
        { key: 'l/read', kind: 'read' },
        { key: 'l/say', kind: 'explain' },
      ]),
    ).toBe('l/say');
    expect(reviewStepOf([{ key: 'l/read', kind: 'read' }])).toBe('l/read');
    expect(reviewStepOf([])).toBeNull();
  });

  it("sends a weak answer's topic as the plugin step that teaches it, through Review's API", async () => {
    const t = setup((topic) =>
      topic === 'SQL joins' ? { pluginId: 'sql', lessonId: null } : null,
    );
    const sent = await t.service.send('u1', [
      { topic: 'SQL joins', question: 'Explain an inner join', score: 4 },
      { topic: 'SQL joins', question: 'And a left join?', score: 3 },
      { topic: 'SQL joins', question: 'Strong one', score: 9 },
      { topic: 'Kafka', question: 'What is a partition?', score: 2 },
    ]);
    const step = reviewStepOf(sql.lessons[0]!.steps)!;
    // Once per step, the plugin installed so Review shows it, reason EXPLAIN_LOW.
    expect(t.added).toEqual([{ pluginId: 'sql', stepId: step, reason: 'EXPLAIN_LOW' }]);
    expect(t.installed).toEqual(['sql']);
    expect(sent).toEqual([{ pluginId: 'sql', stepId: step, name: 'Lesson for SQL joins' }]);
  });

  it('falls back to the question when there is no topic, and never throws', async () => {
    const t = setup((topic) =>
      topic.includes('index') ? { pluginId: 'sql', lessonId: null } : null,
    );
    await expect(
      t.service.send('u1', [{ topic: null, question: 'When does an index help?', score: 5 }]),
    ).resolves.toHaveLength(1);

    const broken = new WeakAnswersService({
      lessonFor: () => {
        throw new Error('boom');
      },
    } as unknown as PlaygroundsService);
    await expect(broken.send('u1', [{ topic: 'x', question: 'y', score: 1 }])).resolves.toEqual([]);
    await expect(
      new WeakAnswersService().send('u1', [{ topic: 'x', question: 'y', score: 1 }]),
    ).resolves.toEqual([]);
  });
});
