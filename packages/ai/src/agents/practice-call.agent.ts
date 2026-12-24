import { z } from 'zod';

import type { AIProvider, CallContext, PromptSpec } from '../provider/ai-provider.port.js';

import { prepAnswerGradeSchema, prepAnswerGraderAgent } from './interview-prep.agent.js';
import { list, optionalText, text } from './lenient.js';
import { PROMPT_VERSION } from './policy.js';

/**
 * Practice call (docs/practice-call.md): the user practises an interview with
 * a friend over a WhatsApp or Teams call, and the desktop app hears both
 * sides. After the user has answered a question, their own answer is graded
 * here; questions they didn't answer get a strong answer only after the call.
 *
 * The grader is interview prep's (`prepAnswerGraderAgent`): the same CV,
 * honesty and line-by-line rules, word for word. A friend's question has no
 * written key points, so the grader decides what a strong answer covers
 * first; it also names the question's topic, for the review's weakest topics.
 *
 * Never an answer before the user's own: nothing here runs for a question
 * until the user has answered it, or the call has ended.
 */

export const practiceCallGradeSchema = prepAnswerGradeSchema.extend({
  /** The question's subject in one to four words ("React hooks", "SQL indexes", "Introduction"). */
  topic: optionalText(60).optional(),
});

export type PracticeCallGradeOutput = z.infer<typeof practiceCallGradeSchema>;

export interface PracticeCallGradeInput {
  question: string;
  /** The user's own answer, as speech recognition wrote it down. */
  answer: string;
  role: string | null;
  resume: string | null;
  jobDescription: string | null;
  technologies: readonly string[];
}

/** What the grader is told on top of interview prep's rules. */
export const PRACTICE_CALL_GRADER_NOTE = `This answer was spoken on a practice call with a friend and written down by speech recognition.
- Ignore transcription slips (a misheard word, missing punctuation, a name spelled oddly) unless the meaning itself is wrong; quote the candidate's words as they were transcribed.
- The question was also transcribed: when part of it is garbled, grade the answer to the question the friend clearly meant.
- topic: the question's subject in one to four words ("React hooks", "SQL indexes", "Introduction", "Salary"), so weak topics can be grouped.`;

export const practiceCallGraderAgent = {
  name: 'practice-call-grader' as const,
  promptVersion: PROMPT_VERSION,
  contract: practiceCallGradeSchema,

  buildPrompt(input: PracticeCallGradeInput): PromptSpec {
    const base = prepAnswerGraderAgent.buildPrompt({
      question: input.question,
      keyPoints: [],
      answer: input.answer,
      role: input.role,
      resume: input.resume,
      jobDescription: input.jobDescription,
      technologies: input.technologies,
    });
    const [system, ...rest] = base.messages;
    return {
      ...base,
      messages: [
        { role: 'system', content: `${system?.content ?? ''}\n\n${PRACTICE_CALL_GRADER_NOTE}` },
        ...rest,
      ],
    };
  },

  async run(
    provider: AIProvider,
    input: PracticeCallGradeInput,
    context: Omit<CallContext, 'agent' | 'promptVersion'>,
  ): Promise<PracticeCallGradeOutput> {
    const result = await provider.structured({
      prompt: practiceCallGraderAgent.buildPrompt(input),
      schema: practiceCallGradeSchema,
      schemaName: 'PracticeCallGrade',
      context: { ...context, agent: 'practice-call-grader', promptVersion: PROMPT_VERSION },
    });
    return result.data;
  },
};

export const practiceCallStrongAnswerSchema = z.object({
  /** The question's subject in one to four words. */
  topic: optionalText(60).optional(),
  /** What a strong answer covers, in short phrases. */
  keyPoints: list(text(240), 1, 6),
  /** A strong answer, in the candidate's voice, about 45 seconds spoken. */
  improvedAnswer: text(2_400),
});

export type PracticeCallStrongAnswerOutput = z.infer<typeof practiceCallStrongAnswerSchema>;

export interface PracticeCallStrongAnswerInput {
  question: string;
  role: string | null;
  resume: string | null;
  jobDescription: string | null;
  technologies: readonly string[];
}

/**
 * A strong answer to a question the user didn't answer on the call. Only
 * ever run after the call has ended (the review): never during it.
 */
export const practiceCallStrongAnswerAgent = {
  name: 'practice-call-strong-answer' as const,
  promptVersion: PROMPT_VERSION,
  contract: practiceCallStrongAnswerSchema,

  buildPrompt(input: PracticeCallStrongAnswerInput): PromptSpec {
    return {
      model: 'reasoning',
      temperature: 0.2,
      maxTokens: 2_000,
      messages: [
        {
          role: 'system',
          content: `A candidate practised an interview with a friend on a call and didn't answer one question. The call is over; write what a strong answer would have been, for them to study.

Rules:
- keyPoints: what a strong answer covers, 3 to 6 short phrases, correct for this role and job.
- improvedAnswer: the answer in the candidate's own voice, first person, as they would say it in about 45 seconds. Plain sentences; a one-line code example only when it is the clearest way to show the point.
- Honesty comes first. Facts about their own work come only from their CV. Never invent experience, clients, team sizes, numbers or tools they don't show. When the question assumes experience they don't have, the answer says so truthfully and shows how they would approach it ("I haven't yet; here is how I would...").
- topic: the question's subject in one to four words ("React hooks", "SQL indexes", "Introduction").
- The question was transcribed by speech recognition: when part of it is garbled, answer the question the friend clearly meant.`,
        },
        {
          role: 'user',
          content: [
            input.role ? `Role: ${input.role}` : '',
            input.jobDescription
              ? `Job description:\n"""\n${input.jobDescription.slice(0, 4_000)}\n"""`
              : '',
            input.technologies.length > 0 ? `Technologies: ${input.technologies.join(', ')}` : '',
            input.resume
              ? `The candidate's CV (their real experience):\n"""\n${input.resume.slice(0, 6_000)}\n"""`
              : "No CV is available: don't claim any specific experience.",
            `Question: ${input.question}`,
          ]
            .filter(Boolean)
            .join('\n\n'),
        },
      ],
    };
  },

  async run(
    provider: AIProvider,
    input: PracticeCallStrongAnswerInput,
    context: Omit<CallContext, 'agent' | 'promptVersion'>,
  ): Promise<PracticeCallStrongAnswerOutput> {
    const result = await provider.structured({
      prompt: practiceCallStrongAnswerAgent.buildPrompt(input),
      schema: practiceCallStrongAnswerSchema,
      schemaName: 'PracticeCallStrongAnswer',
      context: {
        ...context,
        agent: 'practice-call-strong-answer',
        promptVersion: PROMPT_VERSION,
      },
    });
    return result.data;
  },
};
