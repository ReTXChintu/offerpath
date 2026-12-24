import { Module } from '@nestjs/common';

import { LearnAiService } from './application/learn-ai.service.js';
import { PlaygroundRegistryService } from './application/playground-registry.service.js';
import { PlaygroundsService } from './application/playgrounds.service.js';
import { LearnAiController } from './http/learn-ai.controller.js';
import { PlaygroundFilesController } from './http/playground-files.controller.js';
import { PlaygroundsController } from './http/playgrounds.controller.js';

/**
 * Learn's playground plugins: the registry and its published files, installed
 * list, step progress, study days, and Offerpath AI in the lessons
 * (docs/learn.md). The AI goes through the global `UserAiRouter` (modules/ai).
 */
@Module({
  // Files first: `files/:name` must not be read as a plugin id.
  controllers: [PlaygroundFilesController, PlaygroundsController, LearnAiController],
  providers: [PlaygroundsService, PlaygroundRegistryService, LearnAiService],
  exports: [PlaygroundsService],
})
export class PlaygroundsModule {}
