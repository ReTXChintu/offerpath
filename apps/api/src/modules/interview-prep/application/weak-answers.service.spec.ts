import { catalogue } from '@offerpath/plugins';

import type { PlaygroundsService } from '../../playgrounds/application/playgrounds.service.js';
import type { ReviewQueueService } from '../../playgrounds/application/review-queue.service.js';
import { reviewStepOf, WEAK_ANSWER_SCORE, weakAnswers } from '../domain/weak-answers.js';

import { WeakAnswersService, type InterviewAnswer } from './weak-answers.service.js';

type Added = {
  source: string;
  refId: string;
  lesson: unknown;
  prompt: string;
  sourceLabel: string;
};

function setup(match: (topic: string) => { pluginId: string; lessonId: string | null } | null) {
  const added: Added[] = [];
  const reviewed: string[] = [];
  const queue = {
    add: async (_userId: string, input: Added) => {
      added.push(input);
      return { card: { id: `card-${added.length}`, card: { title: input.prompt } }, added: true };
    },
    reviewedAgain: async (_userId: string, source: string, refId: string) => {
      reviewed.push(`${source}:${refId}`);
    },
  } as unknown as ReviewQueueService;
  const playgrounds = {
    lessonFor: (topic: string) => {
      const m = match(topic);
      return m ? { ...m, name: `Lesson for ${topic}` } : null;
    },
  } as unknown as PlaygroundsService;
  return { service: new WeakAnswersService(queue, playgrounds), added, reviewed };
}

const answer = (
  refId: string,
  topic: string | null,
  question: string,
  score: number | null,
): InterviewAnswer => ({
  source: 'prep',
  refId,
  topic,
  question,
  score,
  label: 'From the prep · Gravity',
  prepId: 'p1',
});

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

  it('makes one Review card per weak answer, with the plugin lesson that teaches it as context', async () => {
    const t = setup((topic) =>
      topic === 'SQL joins' ? { pluginId: 'sql', lessonId: null } : null,
    );
    const sent = await t.service.send('u1', [
      answer('q1', 'SQL joins', 'Explain an inner join', 4),
      answer('q2', 'SQL joins', 'And a left join?', 3),
      answer('q3', 'SQL joins', 'Strong one', 9),
      answer('q4', 'Kafka', 'What is a partition?', 2),
    ]);
    const [lessonId, stepId] = reviewStepOf(sql.lessons[0]!.steps)!.split('/');
    const lesson = { pluginId: 'sql', lessonId, stepId, name: 'Lesson for SQL joins' };
    // Each weak answer is its own card; a topic no plugin teaches is a card too.
    expect(t.added.map((a) => a.refId)).toEqual(['q1', 'q2', 'q4']);
    expect(t.added.every((a) => a.source === 'prep')).toBe(true);
    expect(t.added[0]).toMatchObject({ lesson, sourceLabel: 'From the prep · Gravity · 4/10' });
    expect(t.added[2]!.lesson).toBeNull();
    // The good answer reviews its card if one is due.
    expect(t.reviewed).toEqual(['prep:q3']);
    expect(sent.map((x) => x.name)).toEqual([
      'Lesson for SQL joins',
      'Lesson for SQL joins',
      'What is a partition?',
    ]);
    expect(sent[0]).toMatchObject({ pluginId: 'sql', stepId: `${lessonId}/${stepId}` });
  });

  it('falls back to the question when there is no topic, and never throws', async () => {
    const t = setup((topic) =>
      topic.includes('index') ? { pluginId: 'sql', lessonId: null } : null,
    );
    await t.service.send('u1', [answer('q1', null, 'When does an index help?', 5)]);
    expect(t.added[0]!.lesson).toMatchObject({ pluginId: 'sql' });

    const broken = new WeakAnswersService(
      {
        add: async () => {
          throw new Error('boom');
        },
        reviewedAgain: async () => undefined,
      } as unknown as ReviewQueueService,
      { lessonFor: () => null } as unknown as PlaygroundsService,
    );
    await expect(broken.send('u1', [answer('x', 'x', 'y', 1)])).resolves.toEqual([]);
    await expect(new WeakAnswersService().send('u1', [answer('x', 'x', 'y', 1)])).resolves.toEqual(
      [],
    );
  });
});
