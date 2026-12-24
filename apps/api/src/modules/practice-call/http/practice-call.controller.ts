import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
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
  PracticeCallService,
  type GradeResult,
  type PracticeCallSummaryView,
  type PracticeCallView,
  type PracticeExchangeView,
  type TranscriptionPasses,
} from '../application/practice-call.service.js';

const createSchema = z.object({
  prepId: z.string().trim().min(1).nullish(),
  title: z.string().trim().max(120).nullish(),
});

const gradeSchema = z.object({
  question: z.string().trim().min(1).max(2_000),
  /** The user's own words; '' when they didn't answer. */
  answer: z.string().max(8_000),
  /** How long the user spoke (ms), for the "long enough to grade" rule. */
  speechMs: z.number().int().min(0).max(3_600_000).nullish(),
  /** The user went on answering this question: replace and grade again. */
  exchangeId: z.string().trim().min(1).nullish(),
});

/**
 * Practice call (docs/practice-call.md): a practice interview with a friend
 * over a WhatsApp or Teams call, heard by the desktop app. Feedback on the
 * user's own answers only, never an answer before theirs.
 */
@ApiTags('practice-call')
@Controller('practice-calls')
@UseGuards(JwtAuthGuard)
export class PracticeCallController {
  constructor(private readonly calls: PracticeCallService) {}

  @Get('ready')
  @ApiOperation({ summary: 'Whether a practice call can run: it needs a saved OpenAI key' })
  ready(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<{ ready: boolean; reason: string | null }> {
    return this.calls.ready(user.userId);
  }

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<{ calls: PracticeCallSummaryView[] }> {
    return { calls: await this.calls.list(user.userId) };
  }

  @Post()
  @ApiOperation({ summary: 'Start a practice call, optionally for a prep' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createSchema)) body: z.infer<typeof createSchema>,
  ): Promise<PracticeCallView> {
    return this.calls.create(user.userId, body);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string): Promise<PracticeCallView> {
    return this.calls.get(user.userId, id);
  }

  @Post(':id/transcription')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Two short-lived OpenAI transcription passes: the friend and you' })
  transcription(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<TranscriptionPasses> {
    return this.calls.transcription(user.userId, id);
  }

  @Post(':id/exchanges')
  @ApiOperation({ summary: "Save a question and the user's own answer, and grade it" })
  grade(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(gradeSchema)) body: z.infer<typeof gradeSchema>,
  ): Promise<GradeResult> {
    return this.calls.grade(user.userId, id, body);
  }

  @Post(':id/exchanges/:exchangeId/add-to-prep')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Add a question, the user's answer and its grade to the linked prep" })
  addToPrep(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('exchangeId') exchangeId: string,
  ): Promise<PracticeExchangeView> {
    return this.calls.addToPrep(user.userId, id, exchangeId);
  }

  @Post(':id/end')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'End the call and write the review (again: write what is missing)' })
  end(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string): Promise<PracticeCallView> {
    return this.calls.end(user.userId, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string): Promise<void> {
    return this.calls.remove(user.userId, id);
  }
}
