import { z } from 'zod';

import type { AIProvider, CallContext, PromptSpec } from '../provider/ai-provider.port.js';

import { words } from './job-fit.agent.js';
import { list, optionalText, text, wholeNumber } from './lenient.js';
import { PROMPT_VERSION } from './policy.js';
import { SCENARIO_KEY_POINTS, SCENARIO_RULE } from './scenario.js';

/**
 * "Learn first" in an interview prep: before answering questions, the user
 * learns each skill the job asks for.
 *
 * Two agents. The first turns the job description into a learning order of
 * topics (every skill it names, grouped sensibly, foundations first). The
 * second writes one topic's lesson when the user opens it, so a prep costs
 * only the lessons actually read.
 */

// -- The topics --------------------------------------------------------------

export const LESSON_FAMILIARITY = ['NEW', 'REFRESH'] as const;

/** The areas lessons are grouped under, in this order. */
export const LESSON_AREAS = [
  'Languages',
  'Frontend',
  'Backend',
  'Databases',
  'APIs',
  'Cloud and DevOps',
  'Testing and quality',
  'AI',
  'Architecture and practice',
] as const;

export const prepTopicsSchema = z.object({
  topics: list(
    z.object({
      /** A short name: "GraphQL", "AWS for a Node app", "Automated testing". */
      topic: text(80),
      /** Why this job needs it, in one sentence. */
      why: text(240),
      /** What the lesson will cover, as a short phrase list. */
      covers: text(300),
      /** NEW when the CV doesn't show it; REFRESH when it does. */
      familiarity: z.enum(LESSON_FAMILIARITY),
      /** Which area it belongs to, for grouping. */
      area: z.enum(LESSON_AREAS).optional(),
    }),
    3,
    20,
  ),
});

export type PrepTopicsOutput = z.infer<typeof prepTopicsSchema>;

export interface PrepTopicsInput {
  company: string | null;
  role: string | null;
  jobDescription: string | null;
  technologies: readonly string[];
  resume: string | null;
  /** The skills the fit summary found missing, when written. */
  missing?: string | null;
}

const TOPICS_SYSTEM = `You plan what a candidate should learn before an interview, from the job description, so they can answer the questions with real understanding.

Rules:
- Cover every skill, tool and practice the job description names (and the listed technologies), one technology or practice per lesson. Never join two technologies in one lesson: React and Next.js are two lessons, MongoDB and SQL two, Node.js and Express two, REST and GraphQL two, JavaScript and TypeScript two. Name each lesson after its one technology ("PostgreSQL and SQL" is fine: one database and its language).
- When the job involves databases, add a lesson on ORMs and ODMs (Prisma, TypeORM, Mongoose and the like): how they map data to code, migrations, the N+1 problem, when to drop to raw queries.
- 8 to 18 lessons in all.
- area: one of Languages, Frontend, Backend, Databases (ORMs too), APIs, Cloud and DevOps (Git too), Testing and quality, AI, Architecture and practice. Keep each area's lessons together in the order.
- Order them for learning: foundations first, then what builds on them, then the broad practices (testing, cloud, AI integration, delivery).
- familiarity: REFRESH when the CV shows real use of it, NEW when it doesn't. Be honest: a skill only listed in a skills section, with no project using it, is NEW.
- why: one sentence on why this job needs it. covers: the 3-6 ideas the lesson will teach, as a short phrase list.
- Only skills and practices, not soft skills or HR topics (those are practised separately).`;

export const prepTopicsAgent = {
  name: 'prep-topics' as const,
  promptVersion: PROMPT_VERSION,
  contract: prepTopicsSchema,

  buildPrompt(input: PrepTopicsInput): PromptSpec {
    return {
      model: 'reasoning',
      temperature: 0.2,
      maxTokens: 2_500,
      messages: [
        { role: 'system', content: TOPICS_SYSTEM },
        {
          role: 'user',
          content: [
            input.company ? `Company: ${input.company}` : '',
            input.role ? `Role: ${input.role}` : '',
            input.technologies.length > 0 ? `Technologies: ${input.technologies.join(', ')}` : '',
            input.jobDescription
              ? `Job description:\n"""\n${input.jobDescription.slice(0, 10_000)}\n"""`
              : '',
            input.missing ? `Missing from the CV, per the fit summary: ${input.missing}` : '',
            input.resume
              ? `The candidate's CV:\n"""\n${input.resume.slice(0, 8_000)}\n"""`
              : 'No CV was given.',
          ]
            .filter(Boolean)
            .join('\n\n'),
        },
      ],
    };
  },

  async run(
    provider: AIProvider,
    input: PrepTopicsInput,
    context: Omit<CallContext, 'agent' | 'promptVersion'>,
  ): Promise<PrepTopicsOutput> {
    const result = await provider.structured({
      prompt: prepTopicsAgent.buildPrompt(input),
      schema: prepTopicsSchema,
      schemaName: 'PrepTopics',
      context: { ...context, agent: 'prep-topics', promptVersion: PROMPT_VERSION },
    });
    return result.data;
  },
};

// -- One lesson --------------------------------------------------------------

export const prepLessonSchema = z.object({
  /** What it is, in two or three plain sentences. */
  summary: words(90),
  /** Why it matters, for this job. */
  whyItMatters: words(90),
  /** The core ideas, each explained plainly. */
  keyIdeas: list(z.object({ title: text(100), explanation: words(130) }), 2, 7),
  /** One worked example: a scenario, and how the ideas apply to it. */
  example: z.object({
    title: text(120),
    explanation: words(170),
    /** A few lines of illustrative code, or empty when code doesn't help. */
    code: optionalText(1_800),
    language: optionalText(24),
  }),
  /** How interviewers ask about it, and what they listen for. */
  inTheInterview: words(120),
  /** How the candidate's own experience connects, honestly. */
  yourAngle: words(100),
  /** Mistakes and trade-offs people get wrong. */
  pitfalls: list(text(240), 1, 6),
  /** Quick questions to check understanding, with short answers. */
  checkYourself: list(z.object({ question: text(240), answer: words(80) }), 2, 5),
  /** Where to read more: names of official docs or well-known resources, no URLs. */
  learnMore: list(text(160), 0, 4),
});

export type PrepLessonOutput = z.infer<typeof prepLessonSchema>;

export interface PrepLessonInput {
  topic: string;
  why: string;
  covers: string;
  familiarity: (typeof LESSON_FAMILIARITY)[number];
  role: string | null;
  company: string | null;
  jobDescription: string | null;
  resume: string | null;
}

const LESSON_SYSTEM = `You teach one topic to an experienced engineer before a job interview. They told you they feel they know nothing after trying the interview questions, so teach properly: clear, concrete and correct, building from the basics to what an interviewer will probe. No fluff, no motivational talk.

Write the lesson in these parts:
- summary: what it is, in plain words.
- whyItMatters: why this job needs it.
- keyIdeas: the 3-6 core ideas, each explained so it is understood, not just named (how it works, when to use it, the trade-off).
- example: one realistic scenario from this kind of job, worked through. "code" may hold a few lines of illustrative code when it makes the idea clear (otherwise leave it empty); never a full solution to an exercise.
- inTheInterview: how interviewers ask about it and what a strong answer shows.
- yourAngle: how the candidate's own experience (from the CV) connects; when it doesn't, say so plainly and how to talk about learning it, without pretending.
- pitfalls: common mistakes and misconceptions.
- checkYourself: 2-5 short questions with short answers, to test the core ideas.
- learnMore: names of official docs or well-known resources (no URLs).

Be accurate. Prefer current, mainstream practice. When "familiarity" is REFRESH, move faster through the basics and go deeper; when NEW, start from zero. Plain sentences; no markdown inside the fields.`;

export const prepLessonAgent = {
  name: 'prep-lesson' as const,
  promptVersion: PROMPT_VERSION,
  contract: prepLessonSchema,

  buildPrompt(input: PrepLessonInput): PromptSpec {
    return {
      model: 'reasoning',
      temperature: 0.3,
      maxTokens: 5_000,
      messages: [
        { role: 'system', content: LESSON_SYSTEM },
        {
          role: 'user',
          content: [
            `Topic: ${input.topic}`,
            `Why this job needs it: ${input.why}`,
            `Cover: ${input.covers}`,
            `Familiarity: ${input.familiarity}`,
            input.role ? `Role: ${input.role}` : '',
            input.company ? `Company: ${input.company}` : '',
            input.jobDescription
              ? `Job description:\n"""\n${input.jobDescription.slice(0, 6_000)}\n"""`
              : '',
            input.resume
              ? `The candidate's CV:\n"""\n${input.resume.slice(0, 6_000)}\n"""`
              : 'No CV was given.',
          ]
            .filter(Boolean)
            .join('\n\n'),
        },
      ],
    };
  },

  async run(
    provider: AIProvider,
    input: PrepLessonInput,
    context: Omit<CallContext, 'agent' | 'promptVersion'>,
  ): Promise<PrepLessonOutput> {
    const result = await provider.structured({
      prompt: prepLessonAgent.buildPrompt(input),
      schema: prepLessonSchema,
      schemaName: 'PrepLesson',
      context: { ...context, agent: 'prep-lesson', promptVersion: PROMPT_VERSION },
    });
    return result.data;
  },
};

// -- One topic's practice questions -----------------------------------------

export const TOPIC_QUESTION_KINDS = ['TECHNICAL', 'SYSTEM_DESIGN', 'CODING', 'BEHAVIORAL'] as const;

export const topicQuestionsSchema = z.object({
  questions: list(
    z.object({
      kind: z.enum(TOPIC_QUESTION_KINDS),
      /** The idea it tests, short: "Event loop", "Indexes". */
      topic: text(80),
      question: text(600),
      keyPoints: list(text(240), 1, 7),
      difficulty: wholeNumber(1, 5),
    }),
    1,
    10,
  ),
});

export type TopicQuestionsOutput = z.infer<typeof topicQuestionsSchema>;

export interface TopicQuestionsInput {
  topic: string;
  covers: string;
  familiarity: (typeof LESSON_FAMILIARITY)[number];
  /** The lesson's key ideas, when written, so questions test what was taught. */
  keyIdeas: readonly string[];
  role: string | null;
  jobDescription: string | null;
  resume: string | null;
  /** Questions this section already has; new ones must differ. */
  existing: readonly string[];
  count: number;
}

const TOPIC_QUESTIONS_SYSTEM = `You write practice interview questions on ONE technology or topic, for a candidate who has just studied it, before a real interview for the role given.

Rules:
- Order them from easy to hard: first the fundamentals an interviewer checks quickly, then realistic scenarios from this kind of job, then a design or trade-off question. For a topic the CV shows (REFRESH), make one question about how they used it in their own work; for a NEW topic, never assume they used it.
- ${SCENARIO_RULE}
- ${SCENARIO_KEY_POINTS}
- Each question gets 2-6 key points: what a strong answer covers, as short phrases. They must be technically exact (an interviewer would reject a loose simplification), and must not assume experience the CV doesn't show.
- Stay on this topic. Don't repeat or reword the existing questions.
- kind: TECHNICAL for concept and scenario questions, SYSTEM_DESIGN for design, CODING only when the answer is a short piece of code to talk through, BEHAVIORAL for how they used it in their own work.
- No trick questions, no trivia about version numbers. Difficulty 1-5.`;

export const topicQuestionsAgent = {
  name: 'prep-topic-questions' as const,
  promptVersion: PROMPT_VERSION,
  contract: topicQuestionsSchema,

  buildPrompt(input: TopicQuestionsInput): PromptSpec {
    return {
      model: 'reasoning',
      temperature: 0.3,
      maxTokens: 4_000,
      messages: [
        { role: 'system', content: TOPIC_QUESTIONS_SYSTEM },
        {
          role: 'user',
          content: [
            `Topic: ${input.topic}`,
            `It covers: ${input.covers}`,
            `Familiarity: ${input.familiarity}`,
            input.keyIdeas.length > 0 ? `Key ideas taught: ${input.keyIdeas.join('; ')}` : '',
            input.role ? `Role: ${input.role}` : '',
            input.jobDescription
              ? `Job description:\n"""\n${input.jobDescription.slice(0, 5_000)}\n"""`
              : '',
            input.resume
              ? `The candidate's CV:\n"""\n${input.resume.slice(0, 5_000)}\n"""`
              : 'No CV was given.',
            input.existing.length > 0
              ? `Existing questions (don't repeat):\n${input.existing.map((q) => `- ${q}`).join('\n')}`
              : '',
            `Write ${input.count} questions.`,
          ]
            .filter(Boolean)
            .join('\n\n'),
        },
      ],
    };
  },

  async run(
    provider: AIProvider,
    input: TopicQuestionsInput,
    context: Omit<CallContext, 'agent' | 'promptVersion'>,
  ): Promise<TopicQuestionsOutput> {
    const result = await provider.structured({
      prompt: topicQuestionsAgent.buildPrompt(input),
      schema: topicQuestionsSchema,
      schemaName: 'TopicQuestions',
      context: { ...context, agent: 'prep-topic-questions', promptVersion: PROMPT_VERSION },
    });
    return result.data;
  },
};
