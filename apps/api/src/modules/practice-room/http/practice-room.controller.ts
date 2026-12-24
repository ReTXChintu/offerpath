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
  PracticeRoomService,
  type RoomExchangeView,
  type RoomReady,
  type RoomSummary,
  type RoomView,
  type SmallTalk,
  type TranscriptionPass,
} from '../application/practice-room.service.js';
import type { RoomServerMessage } from '../application/room-relay.js';

const createSchema = z.object({
  prepId: z.string().trim().min(1).nullish(),
  title: z.string().trim().max(120).nullish(),
  technologies: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  hintsEnabled: z.boolean().optional(),
});

const updateSchema = z.object({
  hintsEnabled: z.boolean().optional(),
  title: z.string().trim().max(120).nullish(),
});

const connectionId = z.string().regex(/^[\w-]{8,64}$/);

const pollSchema = z.object({
  connectionId,
  after: z.number().int().min(0).default(0),
  /** How long to wait for a message, at most 20 s. */
  waitMs: z.number().int().min(0).max(20_000).default(20_000),
});

const sendSchema = z.object({
  connectionId,
  message: z.object({ type: z.enum(['signal', 'leave']), data: z.unknown().optional() }),
});

const transcriptionSchema = z.object({ side: z.enum(['guest', 'owner']) });
const questionSchema = z.object({ question: z.string().trim().min(1).max(2_000) });
const answerSchema = z.object({ answer: z.string().trim().min(1).max(8_000) });

/** The owner's side of a practice room (docs/practice-room.md). */
@ApiTags('practice-room')
@Controller('practice-rooms')
@UseGuards(JwtAuthGuard)
export class PracticeRoomController {
  constructor(private readonly rooms: PracticeRoomService) {}

  @Get('ready')
  @ApiOperation({ summary: 'Whether a room can be made: an OpenAI key and an HTTPS join page' })
  ready(@CurrentUser() user: AuthenticatedUser): Promise<RoomReady> {
    return this.rooms.ready(user.userId);
  }

  @Get()
  async list(@CurrentUser() user: AuthenticatedUser): Promise<{ rooms: RoomSummary[] }> {
    return { rooms: await this.rooms.list(user.userId) };
  }

  @Post()
  @ApiOperation({ summary: 'Open a practice room; returns the join link for the friend' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createSchema)) body: z.infer<typeof createSchema>,
  ): Promise<{ room: RoomView; link: string }> {
    return this.rooms.create(user.userId, body);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string): Promise<RoomView> {
    return this.rooms.get(user.userId, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateSchema)) body: z.infer<typeof updateSchema>,
  ): Promise<RoomView> {
    return this.rooms.update(user.userId, id, body);
  }

  @Post(':id/link')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'A new join link; the old one stops working' })
  newLink(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<{ link: string; expiresAt: string }> {
    return this.rooms.newLink(user.userId, id);
  }

  @Post(':id/end')
  @HttpCode(HttpStatus.OK)
  end(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string): Promise<RoomView> {
    return this.rooms.end(user.userId, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string): Promise<void> {
    return this.rooms.remove(user.userId, id);
  }

  @Post(':id/signal-ticket')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'A one-time ticket for the signalling WebSocket' })
  signalTicket(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<{ ticket: string; path: string }> {
    return this.rooms.signalTicket(user.userId, id);
  }

  @Post(':id/signal/poll')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Signalling over HTTP: wait for messages (the desktop app)' })
  poll(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(pollSchema)) body: z.infer<typeof pollSchema>,
  ): Promise<{ messages: RoomServerMessage[]; cursor: number; closed: boolean }> {
    return this.rooms.poll(user.userId, id, body);
  }

  @Post(':id/signal/send')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Signalling over HTTP: send one message (the desktop app)' })
  send(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(sendSchema)) body: z.infer<typeof sendSchema>,
  ): Promise<{ delivered: boolean }> {
    return this.rooms.send(user.userId, id, body);
  }

  @Post(':id/transcription')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "A short-lived pass for one side's OpenAI transcription session" })
  transcription(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(transcriptionSchema)) body: z.infer<typeof transcriptionSchema>,
  ): Promise<TranscriptionPass> {
    return this.rooms.transcription(user.userId, id, body.side);
  }

  @Post(':id/exchanges')
  @ApiOperation({ summary: 'A question the friend asked' })
  addExchange(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(questionSchema)) body: z.infer<typeof questionSchema>,
  ): Promise<RoomExchangeView> {
    return this.rooms.addExchange(user.userId, id, body);
  }

  @Post(':id/exchanges/:exchangeId/hints')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Live hints: key points, only while the friend is in the room' })
  hints(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('exchangeId') exchangeId: string,
  ): Promise<RoomExchangeView | SmallTalk> {
    return this.rooms.hints(user.userId, id, exchangeId);
  }

  @Post(':id/exchanges/:exchangeId/answer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Grade the user's answer, line by line" })
  answer(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('exchangeId') exchangeId: string,
    @Body(new ZodValidationPipe(answerSchema)) body: z.infer<typeof answerSchema>,
  ): Promise<RoomExchangeView | SmallTalk> {
    return this.rooms.answer(user.userId, id, exchangeId, body);
  }

  @Post(':id/exchanges/:exchangeId/add-to-prep')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Add the question to the linked prep's practice questions" })
  addToPrep(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('exchangeId') exchangeId: string,
  ): Promise<{ prepQuestionId: string }> {
    return this.rooms.addToPrep(user.userId, id, exchangeId);
  }
}
