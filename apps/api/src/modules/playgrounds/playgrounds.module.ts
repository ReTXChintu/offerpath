import { Module } from '@nestjs/common';

import { PlaygroundRegistryService } from './application/playground-registry.service.js';
import { PlaygroundsService } from './application/playgrounds.service.js';
import { PlaygroundFilesController } from './http/playground-files.controller.js';
import { PlaygroundsController } from './http/playgrounds.controller.js';

/** Learn's playground plugins: installed list, step progress, study days (docs/learn.md). */
@Module({
  // Files first: `files/:name` must not be read as a plugin id.
  controllers: [PlaygroundFilesController, PlaygroundsController],
  providers: [PlaygroundsService, PlaygroundRegistryService],
  exports: [PlaygroundsService],
})
export class PlaygroundsModule {}
