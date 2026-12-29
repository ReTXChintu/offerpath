import { describe, expect, it } from 'vitest';

import { interviewPrepAgent } from './interview-prep.agent.js';
import { interviewerAgent } from './interviewer.agent.js';
import { mockInterviewerAgent } from './mock-interview.agent.js';
import { practiceSetAgent } from './practice-set.agent.js';
import { topicQuestionsAgent } from './prep-lesson.agent.js';
import { questionAgent } from './question.agent.js';
import { SCENARIO_KEY_POINTS, SCENARIO_RULE } from './scenario.js';

const concept = {
  technologyName: 'PostgreSQL',
  conceptName: 'Indexes',
  conceptDescription: 'B-tree indexes and when the planner uses them',
  difficulty: 3,
  learningObjectives: [],
  commonMistakes: [],
};

const PROMPTS = {
  practice: practiceSetAgent.buildPrompt({
    ...concept,
    language: null,
    existingPrompts: [],
    wantMcqs: 5,
    wantTheory: 3,
  }),
  curriculum: questionAgent.buildPrompt(concept),
  prep: interviewPrepAgent.buildPrompt({
    company: 'Acme',
    role: 'Backend developer',
    jobDescription: null,
    technologies: ['PostgreSQL'],
    daysUntil: 3,
  }),
  topic: topicQuestionsAgent.buildPrompt({
    topic: 'Indexes',
    covers: 'B-tree indexes',
    familiarity: 'REFRESH',
    keyIdeas: [],
    role: null,
    jobDescription: null,
    resume: null,
    existing: [],
    count: 6,
  }),
  interviewer: interviewerAgent.buildPrompt({
    mode: 'TECHNICAL',
    targetLevel: 'MID',
    conceptName: 'Indexes',
    conceptDescription: 'B-tree indexes',
    commonMistakes: [],
    transcript: [],
    move: 'OPEN',
    depth: 0,
  }),
  mock: mockInterviewerAgent.buildPrompt({
    company: 'Acme',
    role: 'Backend developer',
    jobDescription: null,
    resume: null,
    technologies: ['PostgreSQL'],
    transcript: [],
    includeDsa: false,
    stage: 'TECHNICAL',
    directive: 'Ask the next question.',
  }),
};

describe('scenario questions', () => {
  it.each(Object.entries(PROMPTS))('%s asks for them', (_name, prompt) => {
    expect(prompt.messages[0]!.content).toContain(SCENARIO_RULE);
  });

  it.each(['practice', 'prep', 'topic'] as const)('%s says what their key points cover', (name) => {
    expect(PROMPTS[name].messages[0]!.content).toContain(SCENARIO_KEY_POINTS);
  });

  it("a scenario never puts words in the candidate's past", () => {
    expect(SCENARIO_RULE).toContain('never claim it happened to the candidate');
  });
});
