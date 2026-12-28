import { Module } from '@nestjs/common';

import { DesktopWaitingService } from './application/desktop-waiting.service.js';
import { DesktopWaitingController } from './http/desktop-waiting.controller.js';

/** "Waiting for your desktop" on the web app (the redesign's change 8). */
@Module({
  controllers: [DesktopWaitingController],
  providers: [DesktopWaitingService],
})
export class DesktopWaitingModule {}
