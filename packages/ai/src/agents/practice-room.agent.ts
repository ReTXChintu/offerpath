import { z } from 'zod';

import type { AIProvider, CallContext, PromptSpec } from '../provider/ai-provider.port.js';

import { list, text } from './lenient.js';
import { PROMPT_VERSION } from './policy.js';

/**
 * Practice room (docs/practice-room.md): a friend asks interview questions
 * in an Offerpath room. When a question ends, this agent writes 3-5 short
 * key points for it: the live hint the user sees while answering, and the
 * key points the grader checks the answer against afterwards.
 *
 * Key points, never a script: short phrases the user can glance at, not
 * sentences to read out. Live hints exist only inside a practice room, with
 * a friend who joined through the room's link (the API checks that before it
 * calls this); never for audio taken from other apps.
 */

export const roomHintsSchema = z.object({
  /** False for small talk ("can you hear me?"), so no card is shown. */
  isQuestion: z.boolean(),
  /** The technology or theme, 1-4 words ("React hooks", "Ownership"). */
  topic: text(60),
  /** 3-5 short phrases, each under about 12 words. Empty when it isn't a question. */
  keyPoints: list(text(160), 0, 5),
});

export type RoomHintsOutput = z.infer<typeof roomHintsSchema>;

export interface RoomHintsInput {
  question: string;
  role: string | null;
  company: string | null;
  jobDescription: string | null;
  technologies: readonly string[];
  /** The candidate's CV, so points about their own work come from it. */
  resume: string | null;
}

export const roomHintsAgent = {
  name: 'practice-room-hints' as const,
  promptVersion: PROMPT_VERSION,
  contract: roomHintsSchema,

  buildPrompt(input: RoomHintsInput): PromptSpec {
    return {
      model: 'fast',
      temperature: 0.2,
      maxTokens: 500,
      messages: [
        {
          role: 'system',
          content: `A friend is asking the candidate practice interview questions. For the question they just asked, list the key points a strong answer covers, so the candidate can glance at them while answering.

Rules:
- 3 to 5 key points, each a short phrase under 12 words. Key points, never a script: no full sentences to read out, no "you could say".
- Most important first. Correct facts only.
- For questions about the candidate's own experience, point at what in their CV fits ("payments ledger on PostgreSQL"). Never invent experience, clients, numbers or tools the CV doesn't show; when it shows nothing that fits, give points for an honest answer ("say you haven't yet; how you would approach it").
- topic: the technology or theme in 1-4 words.
- isQuestion: false when it isn't an interview question (greetings, "can you hear me?", "let's start", thanks). Then keyPoints is empty and topic is "Small talk".`,
        },
        {
          role: 'user',
          content: [
            input.role ? `Role: ${input.role}${input.company ? ` at ${input.company}` : ''}` : '',
            input.technologies.length > 0
              ? `Technologies: ${input.technologies.slice(0, 20).join(', ')}`
              : '',
            input.jobDescription
              ? `Job description:\n"""\n${input.jobDescription.slice(0, 3_000)}\n"""`
              : '',
            input.resume
              ? `The candidate's CV (their real experience):\n"""\n${input.resume.slice(0, 5_000)}\n"""`
              : '',
            `Question: ${input.question.slice(0, 1_500)}`,
          ]
            .filter(Boolean)
            .join('\n\n'),
        },
      ],
    };
  },

  async run(
    provider: AIProvider,
    input: RoomHintsInput,
    context: Omit<CallContext, 'agent' | 'promptVersion'>,
  ): Promise<RoomHintsOutput> {
    const result = await provider.structured({
      prompt: roomHintsAgent.buildPrompt(input),
      schema: roomHintsSchema,
      schemaName: 'PracticeRoomHints',
      context: { ...context, agent: 'practice-room-hints', promptVersion: PROMPT_VERSION },
    });
    return result.data;
  },
};
