import { Inject, Injectable, Logger } from '@nestjs/common';

import { describeAIFailure } from '@offerpath/ai';
import type { AppConfig } from '@offerpath/config';

import { Problems } from '../../../common/http/problem-details.js';
import { APP_CONFIG } from '../../../infrastructure/config/config.module.js';
import { AiFallbackService } from '../../settings/application/ai-fallback.service.js';

/** About 4 MB of audio: twenty minutes of speech in webm/opus. */
const MAX_AUDIO_BYTES = 4_000_000;

/** Words an answer is likely to contain, so they come back spelled right. */
const VOCABULARY =
  'JavaScript, TypeScript, React, Next.js, Node.js, Express, NestJS, MongoDB, PostgreSQL, SQL, Redis, BullMQ, GraphQL, REST, API, AWS, Docker, Kubernetes, CI/CD, Git, Jest, Playwright, OAuth, OpenID Connect, JWT, PKCE, WebSocket, SSE, idempotency, hoisting, closure, async/await, event loop, LLM, RAG, Claude, OpenAI';

/**
 * "Speak" on the desktop and the web: a recorded answer turned into text with
 * the user's own OpenAI key (the same key interview prep falls back to and
 * live practice runs on). The audio is not stored.
 */
@Injectable()
export class SpeechService {
  private readonly logger = new Logger(SpeechService.name);

  constructor(
    private readonly fallback: AiFallbackService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Whether this user can have speech written down (an OpenAI key is saved). */
  async available(userId: string): Promise<boolean> {
    return (await this.fallback.view(userId)).configured && this.fallback.available;
  }

  async transcribe(
    userId: string,
    input: { audioBase64: string; mimeType: string; context?: string | null },
  ): Promise<{ text: string }> {
    const audio = Buffer.from(input.audioBase64, 'base64');
    if (audio.length === 0) throw Problems.validation({ audioBase64: ['No audio was sent.'] });
    if (audio.length > MAX_AUDIO_BYTES) {
      throw Problems.validation({
        audioBase64: ['That recording is too long; keep it under 15 minutes.'],
      });
    }
    const openai = await this.fallback.providerFor(userId);
    if (!openai) {
      throw Problems.aiUnavailable('Speaking needs your OpenAI key. Add it in Settings → AI.');
    }
    const prompt = [input.context?.trim().slice(0, 400), VOCABULARY].filter(Boolean).join('\n');
    const models = [this.config.env.OPENAI_TRANSCRIBE_MODEL, 'gpt-4o-mini-transcribe'].filter(
      (m, i, all) => m && all.indexOf(m) === i,
    );
    let lastError: unknown = null;
    for (const model of models) {
      try {
        const text = await openai.transcribe({
          audio,
          mimeType: input.mimeType,
          model,
          prompt,
          language: 'en',
        });
        return { text };
      } catch (error) {
        lastError = error;
        this.logger.warn(`Transcription with ${model} failed: ${describeAIFailure(error, 300)}`);
      }
    }
    throw Problems.aiUnavailable(describeAIFailure(lastError, 300));
  }
}
