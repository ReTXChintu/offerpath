import { describe, expect, it } from 'vitest';

import {
  SPOKEN_INTERVIEW_RULES,
  mockInterviewReportAgent,
  mockInterviewerAgent,
  mockReportSchema,
} from './mock-interview.agent.js';

const context = {
  company: 'Acme',
  role: 'Frontend Developer',
  jobDescription: 'React and TypeScript.',
  technologies: ['React'],
  resume: 'Built a React dashboard.',
  includeDsa: false,
};

const transcript = [
  {
    order: 0,
    speaker: 'INTERVIEWER' as const,
    stage: 'INTRO' as const,
    kind: 'OPENING',
    text: 'Tell me about yourself.',
  },
  {
    order: 1,
    speaker: 'CANDIDATE' as const,
    stage: 'INTRO' as const,
    kind: 'ANSWER',
    text: 'um so I build react apps',
  },
];

const report = {
  overallScore: 6,
  verdict: 'LEAN_HIRE',
  summary: 'Fine.',
  dimensions: [{ name: 'COMMUNICATION', score: 6, comment: 'Okay.' }],
  questions: [],
  language: { score: 6, patterns: [], note: 'Okay.' },
  strengths: [],
  improvements: [],
  nextSteps: [],
};

describe('mock interviewer, spoken', () => {
  it('adds the spoken rules only to a voice interview', () => {
    const typed = mockInterviewerAgent.buildPrompt({
      ...context,
      stage: 'INTRO',
      directive: 'Follow up.',
      transcript,
    });
    const spoken = mockInterviewerAgent.buildPrompt({
      ...context,
      spoken: true,
      stage: 'INTRO',
      directive: 'Follow up.',
      transcript,
    });
    expect(typed.messages[1]!.content).not.toContain(SPOKEN_INTERVIEW_RULES);
    expect(spoken.messages[1]!.content).toContain(SPOKEN_INTERVIEW_RULES);
    expect(SPOKEN_INTERVIEW_RULES).toContain('no markdown');
    expect(SPOKEN_INTERVIEW_RULES).toContain('never punctuation or spelling');
  });
});

describe('mock interview report, communication', () => {
  it('asks for communication and passes the delivery measures for a voice interview', () => {
    const prompt = mockInterviewReportAgent.buildPrompt({
      ...context,
      spoken: true,
      transcript,
      endedEarly: false,
      delivery: 'Overall: eye contact 70%, 150 words a minute.',
    });
    const user = prompt.messages[1]!.content;
    expect(user).toContain('STAR');
    expect(user).toContain("never judge the person's character");
    expect(user).toContain('Delivery measures:\nOverall: eye contact 70%');
  });

  it('leaves a typed interview without them', () => {
    const user = mockInterviewReportAgent.buildPrompt({
      ...context,
      transcript,
      endedEarly: false,
      delivery: 'ignored',
    }).messages[1]!.content;
    expect(user).not.toContain('STAR');
    expect(user).not.toContain('Delivery measures');
  });

  it('accepts a report without communication, and one with it', () => {
    expect(mockReportSchema.parse(report).communication).toBeUndefined();
    expect(mockReportSchema.parse({ ...report, communication: null }).communication).toBeNull();
    const withIt = mockReportSchema.parse({
      ...report,
      communication: {
        clarity: 'Clear.',
        structure: 'No results in the project answer.',
        confidence: 'Some hedging.',
        enthusiasm: 'Warm.',
        note: 'Practise ending each story with the result.',
      },
    });
    expect(withIt.communication?.structure).toContain('results');
  });
});
