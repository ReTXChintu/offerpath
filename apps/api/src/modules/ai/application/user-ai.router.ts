import { Inject, Injectable } from '@nestjs/common';

import { AIUnavailable, type AIProvider } from '@offerpath/ai';

import { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import { AiFallbackService } from '../../settings/application/ai-fallback.service.js';
import { AISettingsService } from '../../settings/application/ai-settings.service.js';
import { AI_PROVIDER } from '../ai.tokens.js';
import { RecordingAIProvider } from '../infrastructure/recording-ai.provider.js';

export type UserAiSource = 'desktop' | 'openai';

export class NoUserAiError extends Error {
  constructor() {
    super(
      'Your laptop is offline and no OpenAI fallback key is saved. ' +
        'Open Offerpath on your laptop, or add a key in Settings → AI.',
    );
    this.name = 'NoUserAiError';
  }
}

export interface UserAiRunOptions {
  /**
   * Runs right before a call goes to the OpenAI key, and may throw to stop
   * it (Learn's daily cap). Desktop calls never run it.
   */
  beforeOpenAi?: () => Promise<void>;
}

/**
 * Where a user's AI runs, per call, for the features CLAUDE.md allows the
 * fallback for (interview prep, the assistant, Learn's lesson help):
 *
 * 1. Claude on the user's own desktop, whenever it is online with Claude;
 * 2. otherwise the user's own OpenAI key, if they saved one;
 * 3. otherwise nowhere: `NoUserAiError`, and the call waits for the desktop.
 *
 * If the desktop drops in the middle of a call, the call is retried on the
 * fallback key rather than failing.
 */
@Injectable()
export class UserAiRouter {
  constructor(
    @Inject(AI_PROVIDER) private readonly desktop: AIProvider,
    private readonly settings: AISettingsService,
    private readonly fallback: AiFallbackService,
    private readonly prisma: PrismaService,
  ) {}

  async run<T>(
    userId: string,
    call: (provider: AIProvider) => Promise<T>,
    options: UserAiRunOptions = {},
  ): Promise<{ result: T; source: UserAiSource }> {
    if (this.settings.aiAvailable(userId)) {
      try {
        return { result: await call(this.desktop), source: 'desktop' };
      } catch (error) {
        if (!(error instanceof AIUnavailable)) throw error;
        // The desktop went away mid-call: the fallback, if there is one.
        const openai = await this.openai(userId);
        if (!openai) throw error;
        await options.beforeOpenAi?.();
        return { result: await call(openai), source: 'openai' };
      }
    }
    const openai = await this.openai(userId);
    if (!openai) throw new NoUserAiError();
    await options.beforeOpenAi?.();
    return { result: await call(openai), source: 'openai' };
  }

  /** Whether a call for this user could run right now. */
  async canRun(userId: string): Promise<UserAiSource | null> {
    if (this.settings.aiAvailable(userId)) return 'desktop';
    return (await this.fallback.view(userId)).configured && this.fallback.available
      ? 'openai'
      : null;
  }

  private async openai(userId: string): Promise<AIProvider | null> {
    const provider = await this.fallback.providerFor(userId);
    // Recorded in ai_interactions like every other call.
    return provider ? new RecordingAIProvider(provider, this.prisma) : null;
  }
}
