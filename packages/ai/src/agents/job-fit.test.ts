import { describe, expect, it } from 'vitest';

import { jobFitAgent, jobFitSchema, words } from './job-fit.agent.js';
import { prepAnswerGradeSchema } from './interview-prep.agent.js';
import { shorten } from './lenient.js';

const part = (n: number) =>
  Array.from({ length: n }, (_, i) => `word${i}`)
    .join(' ')
    .concat('.');

describe('the job fit', () => {
  it('keeps each section to 100 words, ending at a sentence where it can', () => {
    const long = `${part(60)} ${part(60)}`;
    const parsed = jobFitSchema.parse({
      skillsRequired: long,
      skillsMatched: 'Node.js at iBoon.',
      skillsMissing: 'Kafka.',
      workOverlap: { level: 'STRONG', text: 'APIs every day.' },
      domainOverlap: { level: 'UNKNOWN', text: 'No domain named.' },
      areasToStudy: part(150).replace(/\./g, ''),
    });
    // The first sentence (61 words) fits; the second would pass 100.
    expect(parsed.skillsRequired).toBe(part(60));
    const study = parsed.areasToStudy.replace('…', '').split(/\s+/);
    expect(study.length).toBeLessThanOrEqual(100);
    expect(parsed.areasToStudy.endsWith('…')).toBe(true);
    expect(words(100).parse('short')).toBe('short');
  });

  it('refuses an unknown overlap level', () => {
    expect(
      jobFitSchema.safeParse({
        skillsRequired: 'a',
        skillsMatched: 'b',
        skillsMissing: 'c',
        workOverlap: { level: 'HUGE', text: 'd' },
        domainOverlap: { level: 'NONE', text: 'e' },
        areasToStudy: 'f',
      }).success,
    ).toBe(false);
  });

  it('asks for six short sections from the description and the CV', () => {
    const prompt = jobFitAgent.buildPrompt({
      company: 'Acme',
      role: 'Backend engineer',
      jobDescription: 'Node.js, PostgreSQL.',
      resume: null,
    });
    const [system, user] = prompt.messages;
    expect(system!.content).toContain('under 100 words');
    expect(user!.content).toContain('Company: Acme');
    expect(user!.content).toContain('No CV was given.');
  });
});

describe('shortening text', () => {
  it('never cuts a sentence in the middle when a sentence ends past half the limit', () => {
    const feedback =
      'You missed the architecture. Start with the server calling Claude. Then cover streaming and cancellation with AbortController';
    expect(shorten(feedback, 100)).toBe(
      'You missed the architecture. Start with the server calling Claude.',
    );
    // No sentence end late enough: cut at a word, with an ellipsis.
    expect(shorten('alpha beta gamma delta epsilon', 20)).toBe('alpha beta gamma…');
  });

  it('gives the grader room for its feedback', () => {
    const feedback = `${'A full sentence of feedback. '.repeat(40)}`.trim();
    const parsed = prepAnswerGradeSchema.parse({
      score: 3,
      covered: [],
      missed: [],
      feedback,
    });
    expect(parsed.feedback.length).toBeGreaterThan(900);
    expect(parsed.feedback.endsWith('.')).toBe(true);
  });
});
