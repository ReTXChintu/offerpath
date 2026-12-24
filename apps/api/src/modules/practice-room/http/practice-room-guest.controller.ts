import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import { RateLimitGuard } from '../../../common/http/rate-limit.guard.js';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe.js';
import {
  PracticeRoomService,
  type GuestJoin,
  type GuestRoomPreview,
} from '../application/practice-room.service.js';

const token = z.string().trim().min(1).max(100);

const previewSchema = z.object({ token });

const joinSchema = z.object({
  token,
  name: z.string().trim().min(1).max(60),
  guestId: z.string().trim().max(64).nullish(),
  /** The join screen's "This is an Offerpath practice room…" was seen and accepted. */
  consent: z.literal(true),
});

/**
 * The friend's side (docs/practice-room.md): public, no account, checked by
 * the link's token and rate-limited per address. The token goes in the
 * body, never the URL, so it stays out of access logs.
 */
@ApiTags('practice-room')
@Controller('practice-room-guest')
@UseGuards(RateLimitGuard)
export class PracticeRoomGuestController {
  constructor(private readonly rooms: PracticeRoomService) {}

  @Post('room')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'What the join page shows: the room and who opened it' })
  preview(
    @Body(new ZodValidationPipe(previewSchema)) body: z.infer<typeof previewSchema>,
  ): Promise<GuestRoomPreview> {
    return this.rooms.preview(body.token);
  }

  @Post('join')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Join with a name; returns a one-time signalling ticket' })
  join(
    @Body(new ZodValidationPipe(joinSchema)) body: z.infer<typeof joinSchema>,
  ): Promise<GuestJoin> {
    return this.rooms.join(body.token, body);
  }
}
