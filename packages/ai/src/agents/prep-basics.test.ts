import { describe, expect, it } from 'vitest';
import { zodToJsonSchema } from 'zod-to-json-schema';

import { toStrictSchema } from '../provider/schema/strict-schema.js';

import { prepBasicsAgent, prepBasicsSchema } from './prep-basics.agent.js';

const brief = {
  known: 'LITTLE',
  overview: 'Builds web apps.',
  productsAndClients: 'The posting does not say.',
  sizeAndStage: 'Not known.',
  techAndWork: 'MERN.',
  whyJoin: 'Client work fits you.',
  checkBefore: 'Their website.',
  questionsToAsk: ['What does success look like in three months?'],
};

describe('the prep basics', () => {
  it('takes a brief and the basic questions, tidying sizes', () => {
    const parsed = prepBasicsSchema.parse({
      company: { ...brief, overview: Array.from({ length: 150 }, () => 'word').join(' ') },
      questions: [
        {
          topic: 'Introduction',
          question: 'Tell me about yourself.',
          keyPoints: ['Current role', 'Two highlights'],
          difficulty: 9,
        },
      ],
    });
    expect(parsed.company.overview.split(/\s+/).length).toBeLessThanOrEqual(101);
    expect(parsed.questions[0]!.difficulty).toBe(5);
    expect(() => toStrictSchema(zodToJsonSchema(prepBasicsSchema) as never)).not.toThrow();
  });

  it('asks for honesty about the company and uses saved answers as facts', () => {
    const prompt = prepBasicsAgent.buildPrompt({
      company: 'Gravity Engineering Services',
      role: 'Senior Full Stack Developer',
      jobDescription: 'MERN and AI.',
      resume: 'CV text',
      posting: { url: 'https://example.com/job', location: 'Remote' },
      savedAnswers: [{ question: 'Notice period', answer: '15-30 days' }],
    });
    const [system, user] = prompt.messages;
    expect(system!.content).toContain('You have no web access');
    expect(system!.content).toContain('Never invent facts');
    expect(system!.content).toContain('Why are you looking for a change?');
    expect(user!.content).toContain('- Notice period: 15-30 days');
    expect(user!.content).toContain('Posting: https://example.com/job');
  });
});
