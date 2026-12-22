import { describe, expect, it } from 'vitest';
import { zodToJsonSchema } from 'zod-to-json-schema';

import { toStrictSchema } from '../provider/schema/strict-schema.js';

import {
  prepLessonAgent,
  prepLessonSchema,
  prepTopicsAgent,
  prepTopicsSchema,
} from './prep-lesson.agent.js';

describe('learn first', () => {
  it('lists topics in learning order and converts to strict schemas', () => {
    const parsed = prepTopicsSchema.parse({
      topics: Array.from({ length: 16 }, (_, i) => ({
        topic: `Topic ${i}`,
        why: 'Listed in the JD.',
        covers: 'a, b, c',
        familiarity: i % 2 ? 'NEW' : 'REFRESH',
      })),
    });
    expect(parsed.topics).toHaveLength(14);
    expect(() => toStrictSchema(zodToJsonSchema(prepTopicsSchema) as never)).not.toThrow();
    expect(() => toStrictSchema(zodToJsonSchema(prepLessonSchema) as never)).not.toThrow();
  });

  it('asks for every skill in the description, honestly marked new or refresh', () => {
    const [system, user] = prepTopicsAgent.buildPrompt({
      company: 'Acme',
      role: 'Backend',
      jobDescription: 'Node.js, GraphQL, AWS.',
      technologies: [],
      resume: 'CV',
      missing: 'GraphQL, AWS',
    }).messages;
    expect(system!.content).toContain('Cover every skill');
    expect(system!.content).toContain('is NEW');
    expect(user!.content).toContain('Missing from the CV, per the fit summary: GraphQL, AWS');
  });

  it('teaches from zero for a new topic, and keeps example code optional', () => {
    const parsed = prepLessonSchema.parse({
      summary: 'A query language.',
      whyItMatters: 'Clients ask for exactly what they need.',
      keyIdeas: [
        { title: 'Schema', explanation: 'Types and fields.' },
        { title: 'Resolvers', explanation: 'Fetch each field.' },
      ],
      example: { title: 'Orders', explanation: 'Batch loads.', code: '', language: '' },
      inTheInterview: 'N+1.',
      yourAngle: 'REST at iBoon.',
      pitfalls: ['Depth limits'],
      checkYourself: [
        { question: 'N+1?', answer: 'One query per item.' },
        { question: 'DataLoader?', answer: 'Batches loads.' },
      ],
      learnMore: [],
    });
    expect(parsed.example.code).toBe('');
    const prompt = prepLessonAgent.buildPrompt({
      topic: 'GraphQL',
      why: 'Listed.',
      covers: 'schemas',
      familiarity: 'NEW',
      role: null,
      company: null,
      jobDescription: null,
      resume: null,
    });
    expect(prompt.messages[0]!.content).toContain('when NEW, start from zero');
    expect(prompt.messages[1]!.content).toContain('Familiarity: NEW');
  });
});
