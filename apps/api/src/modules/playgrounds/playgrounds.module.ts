import { Module } from '@nestjs/common';

import { PlaygroundsService } from './application/playgrounds.service.js';
import { PlaygroundsController } from './http/playgrounds.controller.js';

/** Learn's playground plugins: installed list, step progress, study days (docs/learn.md). */
@Module({
  controllers: [PlaygroundsController],
  providers: [PlaygroundsService],
  exports: [PlaygroundsService],
})
export class PlaygroundsModule {}
