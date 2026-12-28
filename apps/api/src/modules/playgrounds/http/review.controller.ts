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
import type { ReviewCardView, ReviewQueueView } from '@offerpath/playgrounds';
import { z } from 'zod';

import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../../common/http/current-user.decorator.js';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe.js';
import { JwtAuthGuard } from '../../auth/infrastructure/jwt-auth.guard.js';
import { ReviewQueueService, type GradeReply } from '../application/review-queue.service.js';

const id = z.string().min(1).max(40);
const text = (max: number) => z.string().max(max).nullish();

const linkSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('step'),
    pluginId: z.string().max(60),
    lessonId: z.string().max(60),
    stepId: z.string().max(60),
  }),
  z.object({ kind: z.literal('prep-question'), prepId: id, questionId: id }),
  z.object({ kind: z.literal('mock'), interviewId: id }),
  z.object({
    kind: z.literal('path'),
    // An app path, never another site.
    path: z
      .string()
      .regex(/^\/[^/]/)
      .max(300),
    label: z.string().max(60).optional(),
  }),
]);

/** A card from the Interviews side (a weak practice answer) or any other source. */
const cardSchema = z.object({
  source: z.enum(['prep', 'mock', 'explain', 'practice']),
  refId: z.string().min(1).max(200),
  reason: z.string().max(30).optional(),
  title: text(120),
  prompt: z.string().min(1).max(2000),
  answer: text(4000),
  said: text(4000),
  note: text(2000),
  sourceLabel: text(120),
  prepId: id.nullish(),
  link: linkSchema.nullish(),
});

const gradeSchema = z
  .object({
    grade: z.enum(['missed', 'almost', 'got-it']).optional(),
    choice: z.number().int().min(0).max(9).optional(),
  })
  .refine((b) => b.grade !== undefined || b.choice !== undefined, {
    message: 'Send a grade (missed, almost, got-it) or a choice.',
  });

/**
 * One Review queue for every mistake (docs/learn.md "The Review queue"):
 * plugin steps, prep answers, mock interviews, explain it back, practice
 * and the old Recall cards, spaced with SM-2.
 */
@ApiTags('review')
@Controller('review')
@UseGuards(JwtAuthGuard)
export class ReviewController {
  constructor(private readonly queue: ReviewQueueService) {}

  @Get('queue')
  @ApiOperation({ summary: 'Every review card, due first; due counts by source' })
  list(@CurrentUser() user: AuthenticatedUser): Promise<ReviewQueueView> {
    return this.queue.queue(user.userId);
  }

  @Post('cards')
  @ApiOperation({
    summary: 'Add a card (a weak practice answer…); the same refId refreshes the card it made',
  })
  add(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(cardSchema)) body: z.infer<typeof cardSchema>,
  ): Promise<{ card: ReviewCardView; added: boolean }> {
    return this.queue.add(user.userId, body);
  }

  @Post('cards/:id/grade')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Missed, Almost or Got it (or a choice on a recall card): SM-2' })
  grade(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ZodValidationPipe(id)) cardId: string,
    @Body(new ZodValidationPipe(gradeSchema)) body: z.infer<typeof gradeSchema>,
  ): Promise<GradeReply> {
    return this.queue.grade(user.userId, cardId, body);
  }

  @Delete('cards/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Take a card out of the queue' })
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ZodValidationPipe(id)) cardId: string,
  ): Promise<void> {
    await this.queue.remove(user.userId, cardId);
  }
}
