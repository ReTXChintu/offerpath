import { Module } from '@nestjs/common';

import { CalendarModule } from '../calendar/calendar.module.js';
import { InterviewPrepModule } from '../interview-prep/interview-prep.module.js';
import { PlaygroundsModule } from '../playgrounds/playgrounds.module.js';
import { RoutinesModule } from '../routines/routines.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { SyncModule } from '../sync/sync.module.js';

import { AssistantService } from './application/assistant.service.js';
import { AssistantController } from './http/assistant.controller.js';

/**
 * Offerpath's assistant (docs/assistant.md): ask anything from any page; it
 * answers, or adds to today's learning, the calendar or an interview prep.
 */
@Module({
  imports: [
    RoutinesModule,
    CalendarModule,
    InterviewPrepModule,
    SettingsModule,
    SyncModule,
    PlaygroundsModule,
  ],
  controllers: [AssistantController],
  providers: [AssistantService],
})
export class AssistantModule {}
