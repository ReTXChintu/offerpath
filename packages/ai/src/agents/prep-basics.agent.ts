import { z } from 'zod';

import type { AIProvider, CallContext, PromptSpec } from '../provider/ai-provider.port.js';

import { words } from './job-fit.agent.js';
import { list, text, wholeNumber } from './lenient.js';
import { PROMPT_VERSION } from './policy.js';

/**
 * The basics of an interview prep, beside the technical questions: a short
 * brief on the company, and the questions nearly every interview starts or
 * ends with (introduce yourself, walk me through a project, why are you
 * switching, why us, salary and notice period, any questions for us), with
 * key points drawn from the candidate's CV and their own saved answers.
 *
 * The AI has no web access here, so the brief is honest about what it knows:
 * the posting, and what Claude already knows about the company, and a list
 * of what to check before the day.
 */

export const COMPANY_KNOWN = ['WELL_KNOWN', 'SOME', 'LITTLE'] as const;

export const companyBriefSchema = z.object({
  /** How much is known beyond the posting. */
  known: z.enum(COMPANY_KNOWN),
  /** What the company does, in plain words. */
  overview: words(100),
  /** Products, services and the kind of clients they serve. */
  productsAndClients: words(100),
  /** Size, age, funding or ownership, offices, as far as known. */
  sizeAndStage: words(70),
  /** Their tech and how they work, mostly from the posting. */
  techAndWork: words(100),
  /** Honest reasons this company fits the candidate, for "why us". */
  whyJoin: words(100),
  /** What to read up on or verify before the interview. */
  checkBefore: words(80),
  /** Good questions to ask the interviewer. */
  questionsToAsk: list(text(200), 1, 5),
});

export const basicsQuestionSchema = z.object({
  /** "Introduction", "Project: AI-LMS", "Why switch", "Salary"... */
  topic: text(80),
  question: text(400),
  keyPoints: list(text(260), 1, 7),
  difficulty: wholeNumber(1, 5),
});

export const prepBasicsSchema = z.object({
  company: companyBriefSchema,
  questions: list(basicsQuestionSchema, 1, 14),
});

export type CompanyBriefOutput = z.infer<typeof companyBriefSchema>;
export type PrepBasicsOutput = z.infer<typeof prepBasicsSchema>;

export interface PrepBasicsInput {
  company: string | null;
  role: string | null;
  jobDescription: string | null;
  resume: string | null;
  /** The posting's address and location, when the prep came from an application. */
  posting?: { url: string | null; location: string | null } | null;
  /** The candidate's own saved answers to application questions: facts to use. */
  savedAnswers?: readonly { question: string; answer: string }[];
}

const SYSTEM = `You prepare a candidate for the questions almost every interview has, beyond the technical ones, and brief them on the company. Be concrete, honest and practical. Write for the candidate, in plain sentences.

Part 1, "company": a brief on the company.
- You have no web access. Use the job posting and what you already know. Set "known": WELL_KNOWN when you know the company well (a large or famous company), SOME when you know a little, LITTLE when you know nothing beyond the posting.
- Never invent facts: no made-up products, clients, funding, headcount, founders or offices. When something isn't known, say so in a few words ("The posting doesn't say, and this company isn't widely known.").
- overview, productsAndClients, sizeAndStage, techAndWork: as far as known. techAndWork uses the posting's stack and work style (remote, client-facing, team size).
- whyJoin: honest reasons this role and company fit this candidate, tied to their CV (a domain they worked in, the stack, the kind of clients), to use when asked "why us".
- checkBefore: what to look up on the company's website or LinkedIn before the interview, concretely.
- questionsToAsk: 3-5 good questions for the interviewer about the team, the work and how success is measured. No questions about leave or perks.

Part 2, "questions": these interview basics, in this order, each with 3-6 key points a strong answer covers, tailored to this candidate and role:
1. Introduce yourself ("Tell me about yourself"): key points give a 60-90 second structure (current role, two highlights relevant to this job with a number each, why this role now), using the CV.
2. Walk me through your most relevant project: name the CV project that best fits this job in the question; key points: problem, their own role, architecture, a hard decision, the result.
3. A second project: another CV project relevant to the role, or the hardest problem they solved.
4. Why are you looking for a change? Key points give honest, positive framing (growth, scale, the kind of work this role offers); never criticise the current employer; never invent a reason: offer framings that fit the CV and say they should pick the true one.
5. Why do you want to join this company? Use whyJoin.
6. Why should we hire you for this role? Their strongest matches to the job.
7. Your strengths, and a weakness you are working on: a real, non-fatal weakness with what they do about it (for example a gap the job description shows).
8. Where do you see yourself in three to five years?
9. Your current and expected salary, if saved answers give figures: state their own figures exactly as saved; otherwise how to answer without naming a number first.
10. Your notice period and when you can join: from their saved answers only.
11. Do you have any questions for us? Use questionsToAsk.
Use the candidate's saved answers as facts (notice period, salary, location, work preferences). Never make up a number, a date, a reason or an experience the CV and saved answers don't show. Difficulty is 1-3 for these.

Sizes: company parts are short paragraphs (100 words at most each); key points are short phrases.`;

export const prepBasicsAgent = {
  name: 'prep-basics' as const,
  promptVersion: PROMPT_VERSION,
  contract: prepBasicsSchema,

  buildPrompt(input: PrepBasicsInput): PromptSpec {
    const saved = (input.savedAnswers ?? []).slice(0, 30);
    return {
      model: 'reasoning',
      temperature: 0.3,
      maxTokens: 6_000,
      messages: [
        { role: 'system', content: SYSTEM },
        {
          role: 'user',
          content: [
            input.company ? `Company: ${input.company}` : 'Company: not named',
            input.role ? `Role: ${input.role}` : '',
            input.posting?.location ? `Location: ${input.posting.location}` : '',
            input.posting?.url ? `Posting: ${input.posting.url}` : '',
            input.jobDescription
              ? `Job description:\n"""\n${input.jobDescription.slice(0, 10_000)}\n"""`
              : 'No job description was given.',
            input.resume
              ? `The candidate's CV:\n"""\n${input.resume.slice(0, 10_000)}\n"""`
              : 'No CV was given.',
            saved.length > 0
              ? `The candidate's saved answers to application questions (facts):\n${saved
                  .map((a) => `- ${a.question.slice(0, 200)}: ${a.answer.slice(0, 400)}`)
                  .join('\n')}`
              : 'No saved answers.',
          ]
            .filter(Boolean)
            .join('\n\n'),
        },
      ],
    };
  },

  async run(
    provider: AIProvider,
    input: PrepBasicsInput,
    context: Omit<CallContext, 'agent' | 'promptVersion'>,
  ): Promise<PrepBasicsOutput> {
    const result = await provider.structured({
      prompt: prepBasicsAgent.buildPrompt(input),
      schema: prepBasicsSchema,
      schemaName: 'PrepBasics',
      context: { ...context, agent: 'prep-basics', promptVersion: PROMPT_VERSION },
    });
    return result.data;
  },
};
