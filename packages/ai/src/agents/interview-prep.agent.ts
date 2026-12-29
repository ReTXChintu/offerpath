import { z } from 'zod';

import type { AIProvider, CallContext, PromptSpec } from '../provider/ai-provider.port.js';

import { list, optionalText, text, wholeNumber } from './lenient.js';
import { PROMPT_VERSION } from './policy.js';
import { SCENARIO_KEY_POINTS, SCENARIO_RULE } from './scenario.js';

/**
 * Prepares the user for one real interview: from a job description and/or a
 * list of technologies, and the date, it writes a focused plan and a set of
 * likely questions with what a strong answer covers. A second agent grades
 * the user's practice answers against those key points.
 *
 * Questions are the interviewer's, not exercises: no answer text is shown
 * up front, only the key points, after the user has tried. With the user's
 * CV, questions probe what they claim; with DSA on, some are algorithm
 * problems.
 */

export const PREP_QUESTION_KINDS = [
  'TECHNICAL',
  'SYSTEM_DESIGN',
  'CODING',
  'BEHAVIORAL',
  'COMPANY',
  'DSA',
] as const;

export const prepQuestionSchema = z.object({
  kind: z.enum(PREP_QUESTION_KINDS),
  /** The technology or theme it belongs to ("React", "Ownership", ...). */
  topic: text(80),
  question: text(600),
  /** What a strong answer covers, as short points. Shown after the attempt. */
  keyPoints: list(text(240), 1, 7),
  difficulty: wholeNumber(1, 5),
});

export const interviewPrepSchema = z.object({
  /** Two or three sentences: what this interview will most likely test, and why. */
  summary: text(900),
  focusAreas: list(
    z.object({
      topic: text(80),
      why: text(300),
      priority: wholeNumber(1, 3),
    }),
    1,
    8,
  ),
  /** One entry per day until the interview (the last is the day before). */
  schedule: list(z.object({ day: wholeNumber(1, 30), focus: text(240) }), 1, 14),
  questions: list(prepQuestionSchema, 1, 24),
});

export type PrepQuestionOutput = z.infer<typeof prepQuestionSchema>;
export type InterviewPrepOutput = z.infer<typeof interviewPrepSchema>;

export interface InterviewPrepInput {
  company: string | null;
  role: string | null;
  jobDescription: string | null;
  technologies: readonly string[];
  /** The CV the user interviews with, as text. */
  resume?: string | null;
  /** Add data structures and algorithms questions. */
  includeDsa?: boolean;
  /** Whole days from now until the interview (0 = today). */
  daysUntil: number;
  /** What the user already practised, so the plan doesn't repeat it. */
  knownStrengths?: readonly string[];
  count?: number;
}

export const interviewPrepAgent = {
  name: 'interview-prep' as const,
  promptVersion: PROMPT_VERSION,
  contract: interviewPrepSchema,

  buildPrompt(input: InterviewPrepInput): PromptSpec {
    const count = input.count ?? 12;
    const days = Math.max(1, Math.min(14, input.daysUntil));
    return {
      model: 'reasoning',
      temperature: 0.3,
      maxTokens: 6_000,
      messages: [
        {
          role: 'system',
          content: `You prepare an engineer for one specific, real interview. Be concrete and honest.

Rules:
- Ground everything in the job description and the listed technologies. If both are thin, say so in the summary and stay with fundamentals.
- Questions are what an interviewer for THIS role would actually ask: a mix of technical depth, at least one system or design question when the role is mid-level or above, and two or three behavioral questions tied to the role's responsibilities.
- ${SCENARIO_RULE}
- ${SCENARIO_KEY_POINTS}
- Each question gets 2-7 key points: what a strong answer must cover. Points, not a model answer to memorise. They must be technically exact: an interviewer would reject an imprecise point (say "let and const are hoisted but stay in the temporal dead zone", never "not hoisted").
- Order focus areas by how likely they are to be tested and how costly a gap would be (priority 1 = highest).
- The schedule fits the days left. With one day, it is one focused day. Never more days than are left.
- No trick questions, no trivia about version numbers.
- Introduction, project walk-throughs and HR questions (why switch, why this company, salary, notice period) are written separately: don't include them.
- When a CV is given, tie some questions to what it claims (a project, a technology, a number) the way a real interviewer probes a CV, and weigh the focus areas by the gap between the CV and the job.
- Key points for questions about the candidate's own experience must fit what the CV shows. Never assume experience it doesn't show (foreign clients, time zones, team sizes, tools): write such a point as "if asked about X, answer honestly and say how you would handle it".
- When DSA is asked for, include 3 or 4 questions of kind DSA: algorithm and data-structure problems at the level this role's interviews use (arrays, hashing, two pointers, trees, graphs, heaps, dynamic programming...). State each like an interview problem with a small example; the key points are the approach, its time and space complexity, and the edge cases. Without DSA, use no DSA questions.

Sizes (longer text is cut off):
- summary: two or three sentences, under 900 characters.
- focus area topic: a short name, under 80 characters ("React rendering", not a sentence); why: one sentence. Priority is 1, 2 or 3 only.
- schedule focus: one line per day. Question topic: a short name, under 80 characters. Difficulty is 1-5.
- key points: short phrases, under 240 characters each.`,
        },
        {
          role: 'user',
          content: [
            input.company ? `Company: ${input.company}` : '',
            input.role ? `Role: ${input.role}` : '',
            input.technologies.length > 0
              ? `Technologies to prepare: ${input.technologies.join(', ')}`
              : '',
            input.jobDescription
              ? `Job description:\n"""\n${input.jobDescription.slice(0, 12_000)}\n"""`
              : '',
            input.resume ? `The candidate's CV:\n"""\n${input.resume.slice(0, 12_000)}\n"""` : '',
            input.includeDsa ? 'Include DSA questions.' : '',
            input.knownStrengths && input.knownStrengths.length > 0
              ? `Already strong in: ${input.knownStrengths.join(', ')}`
              : '',
            `Days until the interview: ${days}`,
            `Write ${count} questions.`,
          ]
            .filter(Boolean)
            .join('\n\n'),
        },
      ],
    };
  },

  async run(
    provider: AIProvider,
    input: InterviewPrepInput,
    context: Omit<CallContext, 'agent' | 'promptVersion'>,
  ): Promise<InterviewPrepOutput> {
    const result = await provider.structured({
      prompt: interviewPrepAgent.buildPrompt(input),
      schema: interviewPrepSchema,
      schemaName: 'InterviewPrep',
      context: { ...context, agent: 'interview-prep', promptVersion: PROMPT_VERSION },
    });
    return result.data;
  },
};

export const prepAnswerGradeSchema = z.object({
  /** 0-10 against the key points, not against perfection. */
  score: wholeNumber(0, 10),
  covered: list(text(240), 0, 7),
  missed: list(text(240), 0, 7),
  /**
   * Wrong facts and self-contradictions in the answer, each with the
   * correct fact ("let and const came in ES6 (2015), not ES7"). Each one
   * lowers the score.
   */
  mistakes: list(text(300), 0, 6).optional(),
  /**
   * Line by line: the candidate's own words that are wrong, contradictory or
   * imprecise, why, and what to say instead.
   */
  corrections: list(
    z.object({
      /** Their words, quoted exactly from the answer. */
      quote: text(300),
      /** What is wrong with it, in a sentence. */
      problem: text(300),
      /** What to say instead, ready to say out loud. */
      better: text(400),
    }),
    0,
    8,
  ).optional(),
  /** Their answer rewritten with every fix: about 45 seconds spoken, in their voice. */
  improvedAnswer: optionalText(2_400).optional(),
  /** A few sentences the user can act on in the next attempt. */
  feedback: text(1_600),
});

export type PrepAnswerGradeOutput = z.infer<typeof prepAnswerGradeSchema>;

export interface PrepAnswerInput {
  question: string;
  keyPoints: readonly string[];
  answer: string;
  role: string | null;
  /** The candidate's CV, so experience questions are judged against their real history. */
  resume?: string | null;
  /**
   * The job description, when the question came from a practice call linked
   * to a prep (`practice-call.agent.ts`): there are no key points then.
   */
  jobDescription?: string | null;
  /** The prep's technologies, with the job description. */
  technologies?: readonly string[];
}

/**
 * What the grader is told when a question has no written key points (a
 * question a friend asked on a practice call): it decides what a strong
 * answer covers first, then grades against that.
 */
export const NO_KEY_POINTS_NOTE =
  'Key points: none were written for this question (a partner asked it in a practice interview). First decide what a strong answer to it covers, 3 to 6 points, for this role and job; then grade against those, and list covered and missed in your own short phrases.';

export const prepAnswerGraderAgent = {
  name: 'interview-prep-grader' as const,
  promptVersion: PROMPT_VERSION,
  contract: prepAnswerGradeSchema,

  buildPrompt(input: PrepAnswerInput): PromptSpec {
    return {
      model: 'reasoning',
      temperature: 0.1,
      maxTokens: 3_500,
      messages: [
        {
          role: 'system',
          content: `You grade one practice answer for a real interview, as a fair senior interviewer would.

Rules:
- Grade against the key points. Score 10 means every point is covered correctly and nothing said is wrong; 0 means nothing relevant.
- List which key points were covered and which were missed, in the key points' own words.
- Check the facts. Put every factual error and every self-contradiction in the answer in "mistakes", each with the correct fact ("let and const came in ES6 (2015), not ES7"; "it first says var can't be redeclared, then that it can"). Take 1 point off the score for each, 2 for a serious misconception an interviewer would stop at. A covered key point doesn't cancel a mistake.
- The key points can themselves be wrong or imprecise. Judge against the correct facts: never credit a wrong claim because a key point states it; put the correction in "mistakes" (for example: "let and const are hoisted too; they sit in the temporal dead zone until declared").
- Judge by meaning, not wording: credit a point when the answer shows it in other words (taking ownership of a problem and buying the team time IS protecting the team).
- Honesty comes first. When a key point assumes experience the candidate's story and CV don't show (for example a foreign client, another time zone, a team size, a tool they never used), it is not "missed": leave it out of both lists, don't lower the score for it, and never suggest they claim it. At most, say in one sentence how to answer truthfully if they are asked about it ("I haven't yet; here is how I would...").
- Never contradict yourself: a point can't be both covered and missed.
- Go through the answer line by line, as a careful interviewer and coach would. For every sentence that is wrong, contradicts another, or is imprecise enough that an interviewer would correct it, add a correction: "quote" is the candidate's words copied exactly, "problem" says what is wrong and why, "better" is what to say instead, ready to say out loud. Leave correct sentences alone; don't nitpick grammar or style.
- improvedAnswer: their own answer rewritten with every correction and the missed key points, in their voice and order, as they would say it in about 45 seconds. Plain sentences; a one-line code example only when it is the clearest way to show the point. Facts about their own work come only from their answer and CV: never add experience they don't have.
- Feedback is specific and actionable: the two or three most important things to change next time, within what really happened.
- A spoken-style, informal answer is fine; judge substance, not grammar.

Sizes: feedback is plain sentences (no markdown, no asterisks, no bullet lists), at most 5 sentences and under 150 words. Each covered or missed item is one short phrase.`,
        },
        {
          role: 'user',
          content: [
            input.role ? `Role: ${input.role}` : '',
            input.resume
              ? `The candidate's CV (their real experience):\n"""\n${input.resume.slice(0, 6_000)}\n"""`
              : '',
            input.jobDescription
              ? `Job description:\n"""\n${input.jobDescription.slice(0, 4_000)}\n"""`
              : '',
            input.technologies && input.technologies.length > 0
              ? `Technologies: ${input.technologies.join(', ')}`
              : '',
            `Question: ${input.question}`,
            input.keyPoints.length > 0
              ? `Key points:\n${input.keyPoints.map((p) => `- ${p}`).join('\n')}`
              : NO_KEY_POINTS_NOTE,
            `Answer:\n"""\n${input.answer.slice(0, 6_000)}\n"""`,
          ]
            .filter(Boolean)
            .join('\n\n'),
        },
      ],
    };
  },

  async run(
    provider: AIProvider,
    input: PrepAnswerInput,
    context: Omit<CallContext, 'agent' | 'promptVersion'>,
  ): Promise<PrepAnswerGradeOutput> {
    const result = await provider.structured({
      prompt: prepAnswerGraderAgent.buildPrompt(input),
      schema: prepAnswerGradeSchema,
      schemaName: 'PrepAnswerGrade',
      context: { ...context, agent: 'interview-prep-grader', promptVersion: PROMPT_VERSION },
    });
    return result.data;
  },
};
