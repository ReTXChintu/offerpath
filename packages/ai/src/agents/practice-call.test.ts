import { describe, expect, it } from 'vitest';

import { NO_KEY_POINTS_NOTE, prepAnswerGraderAgent } from './interview-prep.agent.js';
import {
  PRACTICE_CALL_GRADER_NOTE,
  practiceCallGradeSchema,
  practiceCallGraderAgent,
  practiceCallStrongAnswerAgent,
  practiceCallStrongAnswerSchema,
} from './practice-call.agent.js';

const input = {
  question: 'How does useEffect cleanup work?',
  answer: 'The cleanup runs before the effect runs again and when the component unmounts.',
  role: 'Frontend Developer',
  resume: 'Built a React dashboard at Bhavnika.',
  jobDescription: 'React, TypeScript, testing.',
  technologies: ['React', 'TypeScript'],
};

describe('practiceCallGraderAgent', () => {
  it("is interview prep's grader, with its honesty and line-by-line rules, plus the call's note", () => {
    const prompt = practiceCallGraderAgent.buildPrompt(input);
    const prep = prepAnswerGraderAgent.buildPrompt({ ...input, keyPoints: [] });
    const [system, user] = prompt.messages;
    expect(system!.content.startsWith(prep.messages[0]!.content)).toBe(true);
    expect(system!.content).toContain('Honesty comes first');
    expect(system!.content).toContain('line by line');
    expect(system!.content).toContain(PRACTICE_CALL_GRADER_NOTE);
    expect(user!.content).toBe(prep.messages[1]!.content);
    expect(user!.content).toContain(NO_KEY_POINTS_NOTE);
    expect(user!.content).toContain('Job description:\n"""\nReact, TypeScript, testing.');
    expect(user!.content).toContain('Technologies: React, TypeScript');
    expect(user!.content).toContain('Built a React dashboard at Bhavnika.');
    expect(prompt.model).toBe('reasoning');
  });

  it("leaves interview prep's own prompt as it was when key points are given", () => {
    const user = prepAnswerGraderAgent.buildPrompt({
      question: 'q',
      keyPoints: ['k'],
      answer: 'a',
      role: null,
    }).messages[1]!.content;
    expect(user).toBe('Question: q\n\nKey points:\n- k\n\nAnswer:\n"""\na\n"""');
  });

  it('takes a topic, and works without one', () => {
    const base = { score: 7, covered: ['cleanup timing'], missed: [], feedback: 'Good.' };
    expect(practiceCallGradeSchema.parse({ ...base, topic: 'React hooks' }).topic).toBe(
      'React hooks',
    );
    expect(practiceCallGradeSchema.parse(base).topic).toBeUndefined();
  });
});

describe('practiceCallStrongAnswerAgent', () => {
  it('answers from the CV only, never inventing experience', () => {
    const [system, user] = practiceCallStrongAnswerAgent.buildPrompt(input).messages;
    expect(system!.content).toContain('Honesty comes first');
    expect(system!.content).toContain('Never invent experience');
    expect(user!.content).toContain('Question: How does useEffect cleanup work?');
    const noCv = practiceCallStrongAnswerAgent.buildPrompt({ ...input, resume: null }).messages[1]!
      .content;
    expect(noCv).toContain("don't claim any specific experience");
  });

  it('needs key points and an answer', () => {
    expect(() =>
      practiceCallStrongAnswerSchema.parse({ keyPoints: [], improvedAnswer: 'x' }),
    ).toThrow();
    expect(
      practiceCallStrongAnswerSchema.parse({ keyPoints: ['a'], improvedAnswer: 'I would…' })
        .improvedAnswer,
    ).toBe('I would…');
  });
});
