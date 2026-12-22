import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../../common/http/current-user.decorator.js';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe.js';
import { JwtAuthGuard } from '../../auth/infrastructure/jwt-auth.guard.js';
import {
  CalendarService,
  type CalendarItem,
  type CalendarView,
  type GoogleLinkView,
} from '../application/calendar.service.js';

const when = z
  .string()
  .datetime({ offset: true, message: 'Use an ISO date-time, e.g. 2026-12-24T10:30:00+05:30' });

const linkSchema = z.object({ icsUrl: z.string().trim().min(1).max(500) });

const rangeSchema = z.object({ from: when, to: when });

const remindersSchema = z.object({
  tzOffset: z.coerce.number().int().min(-840).max(840).optional(),
});

const eventSchema = z.object({
  title: z.string().trim().min(1).max(200),
  startsAt: when,
  endsAt: when.nullish(),
  allDay: z.boolean().optional(),
  notes: z.string().trim().max(4000).nullish(),
  remindMinutesBefore: z
    .number()
    .int()
    .min(0)
    .max(60 * 24 * 14)
    .nullish(),
  kind: z.enum(['EVENT', 'REMINDER', 'FOLLOW_UP']).optional(),
});

@ApiTags('calendar')
@Controller('calendar')
@UseGuards(JwtAuthGuard)
export class CalendarController {
  constructor(private readonly calendar: CalendarService) {}

  @Get('google')
  @ApiOperation({ summary: 'Whether a Google Calendar is linked. The address is never returned.' })
  google(@CurrentUser() user: AuthenticatedUser): Promise<GoogleLinkView> {
    return this.calendar.googleView(user.userId);
  }

  @Put('google')
  @ApiOperation({
    summary: "Link a Google Calendar by its secret iCal address; it's read once first",
  })
  link(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(linkSchema)) body: z.infer<typeof linkSchema>,
  ): Promise<GoogleLinkView> {
    return this.calendar.linkGoogle(user.userId, body.icsUrl);
  }

  @Delete('google')
  @ApiOperation({ summary: 'Unlink the Google Calendar and forget its address' })
  unlink(@CurrentUser() user: AuthenticatedUser): Promise<GoogleLinkView> {
    return this.calendar.unlinkGoogle(user.userId);
  }

  @Get('events')
  @ApiOperation({
    summary: 'Google events, recorded interviews, interview preps and own events in a range',
  })
  events(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(rangeSchema)) query: z.infer<typeof rangeSchema>,
  ): Promise<CalendarView> {
    return this.calendar.events(user.userId, new Date(query.from), new Date(query.to));
  }

  @Get('reminders')
  @ApiOperation({ summary: 'Interviews in the next three days first, then today' })
  reminders(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(remindersSchema)) query: z.infer<typeof remindersSchema>,
  ): Promise<CalendarView> {
    return this.calendar.reminders(user.userId, query.tzOffset ?? 0);
  }

  @Post('events')
  @ApiOperation({ summary: 'Add an event' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(eventSchema)) body: z.infer<typeof eventSchema>,
  ): Promise<CalendarItem> {
    return this.calendar.createEvent(user.userId, body);
  }

  @Patch('events/:id')
  @ApiOperation({ summary: 'Change an event' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(eventSchema.partial())) body: Partial<z.infer<typeof eventSchema>>,
  ): Promise<CalendarItem> {
    return this.calendar.updateEvent(user.userId, id, body);
  }

  @Delete('events/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an event' })
  async remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string): Promise<void> {
    await this.calendar.deleteEvent(user.userId, id);
  }
}
