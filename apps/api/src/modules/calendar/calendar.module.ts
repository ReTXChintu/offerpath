import { Module } from '@nestjs/common';

import { SyncModule } from '../sync/sync.module.js';

import { CalendarService } from './application/calendar.service.js';
import { IcsFetcher } from './application/ics-fetcher.js';
import { CalendarController } from './http/calendar.controller.js';

/** The calendar: Google Calendar, recorded interviews, preps and own events (docs/calendar.md). */
@Module({
  imports: [SyncModule],
  controllers: [CalendarController],
  providers: [CalendarService, IcsFetcher],
  exports: [CalendarService],
})
export class CalendarModule {}
