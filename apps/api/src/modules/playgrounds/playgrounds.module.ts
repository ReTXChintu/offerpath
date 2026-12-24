import { Module } from '@nestjs/common';

import { LearnAiService } from './application/learn-ai.service.js';
import { PlaygroundsService } from './application/playgrounds.service.js';
import { LearnAiController } from './http/learn-ai.controller.js';
import { PlaygroundsController } from './http/playgrounds.controller.js';

/**
 * Learn's playground plugins: installed list, step progress, study days,
 * and Offerpath AI in the lessons (docs/learn.md). The AI goes through the
 * global `UserAiRouter` (modules/ai).
 */
@Module({
  controllers: [PlaygroundsController, LearnAiController],
  providers: [PlaygroundsService, LearnAiService],
  exports: [PlaygroundsService],
})
export class PlaygroundsModule {}
