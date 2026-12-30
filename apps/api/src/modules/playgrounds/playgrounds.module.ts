import { Module } from '@nestjs/common';

import { SyncModule } from '../sync/sync.module.js';

import { LearnAiService } from './application/learn-ai.service.js';
import { PlaygroundRegistryService } from './application/playground-registry.service.js';
import { PlaygroundsService } from './application/playgrounds.service.js';
import { ReviewQueueService } from './application/review-queue.service.js';
import { LearnAiController } from './http/learn-ai.controller.js';
import { PlaygroundFilesController } from './http/playground-files.controller.js';
import { PlaygroundsController } from './http/playgrounds.controller.js';
import { ReviewController } from './http/review.controller.js';

/**
 * Learn's playground plugins: the registry and its published files, installed
 * list, step progress, study days, Offerpath AI in the lessons, Learn
 * tracks and the Review queue for every mistake (docs/learn.md). The AI goes through the global `UserAiRouter` (modules/ai).
 */
@Module({
  imports: [SyncModule],
  // Files first: `files/:name` must not be read as a plugin id.
  controllers: [
    PlaygroundFilesController,
    PlaygroundsController,
    LearnAiController,
    ReviewController,
  ],
  providers: [PlaygroundsService, PlaygroundRegistryService, LearnAiService, ReviewQueueService],
  exports: [PlaygroundsService, ReviewQueueService],
})
export class PlaygroundsModule {}
