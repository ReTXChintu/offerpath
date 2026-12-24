import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { LEARN_AI_RUNGS } from '@offerpath/ai';
import { z } from 'zod';

import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../../common/http/current-user.decorator.js';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe.js';
import { JwtAuthGuard } from '../../auth/infrastructure/jwt-auth.guard.js';
import {
  LearnAiService,
  MAX_LEARN_AI_CAP,
  type LearnAiView,
} from '../application/learn-ai.service.js';

const slug = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]*$/)
  .max(60);

const short = (max: number) => z.string().max(max);

/** What the page tells the AI about the step (the plugin's own text). Context, never instructions. */
const stepSchema = z.object({
  pluginTitle: short(120),
  lessonTitle: short(200),
  stepTitle: short(200),
  language: short(40).nullish(),
  concept: short(6_000).nullish(),
  task: short(4_000).nullish(),
  interview: short(2_000).nullish(),
});

const checkSchema = z.object({
  label: short(300),
  expected: short(1_000).nullish(),
  got: short(1_000).nullish(),
  message: short(1_000).nullish(),
});

const code = short(20_000);
const tz = short(60).nullish();

const tutorSchema = z.object({
  /** SHOW_SOLUTION is not here: the solution is the plugin's file, behind the gate. */
  kind: z.enum(LEARN_AI_RUNGS),
  step: stepSchema,
  code: code.nullish(),
  failedCheck: checkSchema.nullish(),
  priorHints: z
    .array(z.object({ kind: z.enum(LEARN_AI_RUNGS), response: short(2_000) }))
    .max(10)
    .optional(),
  tz,
});

const askSchema = z.object({
  step: stepSchema,
  question: z.string().trim().min(1).max(1_500),
  code: code.nullish(),
  failedChecks: z.array(checkSchema).max(10).optional(),
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: short(2_000) }))
    .max(12)
    .optional(),
  tz,
});

const reviewSchema = z.object({
  step: stepSchema,
  code: z.string().min(1).max(20_000),
  solution: code.nullish(),
  tz,
});

const explainSchema = z.object({
  step: stepSchema,
  mode: z.enum(['explain-back', 'say-it']),
  question: z.string().trim().min(1).max(600),
  keyPoints: z.array(short(600)).max(8).default([]),
  answer: z.string().trim().min(1).max(6_000),
  spoken: z.boolean().default(false),
  tz,
});

const capSchema = z.object({ cap: z.number().int().min(0).max(MAX_LEARN_AI_CAP), tz });
const tzQuery = z.object({ tz: short(60).optional() });

/**
 * Offerpath AI in Learn's lessons (docs/learn.md): the help ladder, Ask
 * about this lesson, review my code, explain it back. Desktop Claude first,
 * then the user's OpenAI key with a daily cap.
 */
@ApiTags('playgrounds')
@Controller('playgrounds')
@UseGuards(JwtAuthGuard)
export class LearnAiController {
  constructor(private readonly ai: LearnAiService) {}

  @Get('ai')
  @ApiOperation({ summary: "Learn AI: today's OpenAI calls against the daily cap, and the source" })
  view(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(tzQuery)) query: z.infer<typeof tzQuery>,
  ): Promise<LearnAiView> {
    return this.ai.view(user.userId, query.tz);
  }

  @Put('ai')
  @ApiOperation({ summary: "Set the daily cap on Learn's OpenAI calls" })
  setCap(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(capSchema)) body: z.infer<typeof capSchema>,
  ): Promise<LearnAiView> {
    return this.ai.setCap(user.userId, body.cap, body.tz);
  }

  @Post(':pluginId/steps/:lessonId/:stepId/tutor')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'A rung of the help ladder (Explain the red check, a hint): no code' })
  tutor(
    @CurrentUser() user: AuthenticatedUser,
    @Param('pluginId', new ZodValidationPipe(slug)) pluginId: string,
    @Param('lessonId', new ZodValidationPipe(slug)) lessonId: string,
    @Param('stepId', new ZodValidationPipe(slug)) stepId: string,
    @Body(new ZodValidationPipe(tutorSchema)) body: z.infer<typeof tutorSchema>,
  ) {
    const { tz: zone, ...input } = body;
    return this.ai.tutor(
      user.userId,
      { pluginId, stepId: `${lessonId}/${stepId}`, tz: zone },
      input,
    );
  }

  @Post(':pluginId/steps/:lessonId/:stepId/ask')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Ask about this lesson: teaches, never writes the answer' })
  ask(
    @CurrentUser() user: AuthenticatedUser,
    @Param('pluginId', new ZodValidationPipe(slug)) pluginId: string,
    @Param('lessonId', new ZodValidationPipe(slug)) lessonId: string,
    @Param('stepId', new ZodValidationPipe(slug)) stepId: string,
    @Body(new ZodValidationPipe(askSchema)) body: z.infer<typeof askSchema>,
  ) {
    const { tz: zone, ...input } = body;
    return this.ai.ask(user.userId, { pluginId, stepId: `${lessonId}/${stepId}`, tz: zone }, input);
  }

  @Post(':pluginId/steps/:lessonId/:stepId/review-code')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Line-by-line review of passing code: {quote, problem, better}' })
  review(
    @CurrentUser() user: AuthenticatedUser,
    @Param('pluginId', new ZodValidationPipe(slug)) pluginId: string,
    @Param('lessonId', new ZodValidationPipe(slug)) lessonId: string,
    @Param('stepId', new ZodValidationPipe(slug)) stepId: string,
    @Body(new ZodValidationPipe(reviewSchema)) body: z.infer<typeof reviewSchema>,
  ) {
    const { tz: zone, ...input } = body;
    return this.ai.review(
      user.userId,
      { pluginId, stepId: `${lessonId}/${stepId}`, tz: zone },
      input,
    );
  }

  @Post(':pluginId/steps/:lessonId/:stepId/explain')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Explain it back, or Practise saying it: graded line by line' })
  explain(
    @CurrentUser() user: AuthenticatedUser,
    @Param('pluginId', new ZodValidationPipe(slug)) pluginId: string,
    @Param('lessonId', new ZodValidationPipe(slug)) lessonId: string,
    @Param('stepId', new ZodValidationPipe(slug)) stepId: string,
    @Body(new ZodValidationPipe(explainSchema)) body: z.infer<typeof explainSchema>,
  ) {
    const { tz: zone, ...input } = body;
    return this.ai.explain(
      user.userId,
      { pluginId, stepId: `${lessonId}/${stepId}`, tz: zone },
      input,
    );
  }
}
