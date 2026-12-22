import { z } from 'zod';

import type { AIProvider, CallContext, PromptSpec } from '../provider/ai-provider.port.js';

import { shorten } from './lenient.js';
import { PROMPT_VERSION } from './policy.js';

/**
 * How the candidate fits one job, read from its description and their CV,
 * for the top of an interview prep: what the job asks for, what they have,
 * what they lack, whether their work and domain overlap, and what to study.
 * Each section is short (100 words at most) so it reads in a minute.
 */

export const FIT_WORDS = 100;

/** Trimmed, and cut to `max` words at a sentence end where one is close. */
export function words(max: number) {
  return z
    .string()
    .trim()
    .transform((s) => {
      const all = s.split(/\s+/).filter(Boolean);
      if (all.length <= max) return s;
      // The character index where word `max` ends.
      let end = 0;
      for (let i = 0; i < max; i++) {
        end = s.indexOf(all[i]!, end) + all[i]!.length;
      }
      return shorten(s, end + 1);
    });
}

export const OVERLAP_LEVELS = ['STRONG', 'PARTIAL', 'NONE', 'UNKNOWN'] as const;

const overlapSchema = z.object({
  level: z.enum(OVERLAP_LEVELS),
  text: words(FIT_WORDS),
});

export const jobFitSchema = z.object({
  /** The skills and experience the job asks for, most important first. */
  skillsRequired: words(FIT_WORDS),
  /** Which of those the CV shows, with where. */
  skillsMatched: words(FIT_WORDS),
  /** Which of those the CV doesn't show. */
  skillsMissing: words(FIT_WORDS),
  /** Whether the work the job describes is work the candidate has done. */
  workOverlap: overlapSchema,
  /** Whether the job's industry or product domain is one they have worked in. */
  domainOverlap: overlapSchema,
  /** What to read up on or practise before the interview, most useful first. */
  areasToStudy: words(FIT_WORDS),
});

export type JobFitOutput = z.infer<typeof jobFitSchema>;

export interface JobFitInput {
  company: string | null;
  role: string | null;
  jobDescription: string;
  /** The CV the user interviews with, as text. */
  resume: string | null;
}

export const jobFitAgent = {
  name: 'job-fit' as const,
  promptVersion: PROMPT_VERSION,
  contract: jobFitSchema,

  buildPrompt(input: JobFitInput): PromptSpec {
    return {
      model: 'reasoning',
      temperature: 0.2,
      maxTokens: 2_500,
      messages: [
        {
          role: 'system',
          content: `You compare one job description with one candidate's CV, for the candidate to read before the interview. Be concrete and honest; this is for them, not for a recruiter.

Write six short sections, each under ${FIT_WORDS} words, in plain sentences or a comma-separated list (no markdown, no bullets):
- skillsRequired: the skills, tools and experience the job asks for, most important first. Say the years asked for when stated.
- skillsMatched: which of those the CV shows, naming where (a job, project or number from the CV).
- skillsMissing: which of those the CV does not show. A skill the CV only implies is "not shown", say so. Never invent experience.
- workOverlap: is the day-to-day work the job describes (building APIs, leading a team, client delivery...) work the CV shows? level STRONG, PARTIAL or NONE, and why in a sentence or two.
- domainOverlap: is the job's industry or product domain (healthcare, fintech, e-commerce...) one the CV shows? level STRONG, PARTIAL or NONE; UNKNOWN when the description names no domain. Say what the domain is.
- areasToStudy: what to read up on or practise before this interview, most useful first, tied to the gaps above.

Use only the job description and the CV. When the description is thin (a list of skills only), say so in skillsRequired and keep to what it lists. Without a CV, say in skillsMatched and skillsMissing that no CV was given, and set both overlap levels to UNKNOWN.`,
        },
        {
          role: 'user',
          content: [
            input.company ? `Company: ${input.company}` : '',
            input.role ? `Role: ${input.role}` : '',
            `Job description:\n"""\n${input.jobDescription.slice(0, 12_000)}\n"""`,
            input.resume
              ? `The candidate's CV:\n"""\n${input.resume.slice(0, 12_000)}\n"""`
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
    input: JobFitInput,
    context: Omit<CallContext, 'agent' | 'promptVersion'>,
  ): Promise<JobFitOutput> {
    const result = await provider.structured({
      prompt: jobFitAgent.buildPrompt(input),
      schema: jobFitSchema,
      schemaName: 'JobFit',
      context: { ...context, agent: 'job-fit', promptVersion: PROMPT_VERSION },
    });
    return result.data;
  },
};
