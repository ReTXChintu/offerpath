import { Module } from '@nestjs/common';

import { DownloadsService } from './application/downloads.service.js';
import { VisionModelsService } from './application/vision-models.service.js';
import { DownloadsController } from './http/downloads.controller.js';

/**
 * App builds and the desktop updater manifest (from Job Hunter's backend),
 * and the on-device models: live practice's speaker model, voice mock
 * interviews' vision models.
 */
@Module({
  controllers: [DownloadsController],
  providers: [DownloadsService, VisionModelsService],
})
export class DownloadsModule {}
