import {
  Body,
  Controller,
  Delete,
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
import type {
  InstalledPluginView,
  LearnSummary,
  LearnToday,
  LearnTrack,
  PhoneContent,
  RegistryView,
  StepEventReply,
  StepProgressView,
} from '@offerpath/playgrounds';
import { z } from 'zod';

import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../../common/http/current-user.decorator.js';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe.js';
import { JwtAuthGuard } from '../../auth/infrastructure/jwt-auth.guard.js';
import { PlaygroundsService } from '../application/playgrounds.service.js';

const slug = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]*$/)
  .max(60);

const eventSchema = z.object({
  type: z.enum(['START', 'CHECK', 'HINT', 'SOLUTION', 'PASS']),
  ms: z.number().int().min(0).max(86_400_000).optional(),
  failedChecks: z.array(z.string().max(80)).max(50).optional(),
  contentHash: z.string().min(1).max(64),
  pluginVersion: z.string().min(1).max(40),
  tz: z.string().max(60).optional(),
  attempt: z
    .object({
      failedRuns: z.number().int().min(0).max(10_000),
      hints: z.number().int().min(0).max(100),
      solution: z.boolean(),
    })
    .optional(),
  medal: z
    .object({
      stretch: z.boolean(),
      helped: z.boolean(),
      fromScratch: z.boolean(),
      seconds: z.number().int().min(0).max(86_400),
    })
    .optional(),
});

const dayKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const importSchema = z.object({
  records: z
    .array(
      z.object({
        stepId: z
          .string()
          .regex(/^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/)
          .max(121),
        medal: z.enum(['BRONZE', 'SILVER', 'GOLD']),
        bronzeOn: dayKey.nullish(),
        silverOn: dayKey.nullish(),
        bestSeconds: z.number().int().min(0).max(86_400).nullish(),
      }),
    )
    .max(200),
});

const tzSchema = z.object({ tz: z.string().max(60).optional() });
const goalSchema = z.object({ minutes: z.number().int().min(5).max(240) });

/** Learn's playground plugins (docs/learn.md). */
@ApiTags('playgrounds')
@Controller('playgrounds')
@UseGuards(JwtAuthGuard)
export class PlaygroundsController {
  constructor(private readonly playgrounds: PlaygroundsService) {}

  @Get('summary')
  @ApiOperation({
    summary: 'Everything Learn shows: goal, today, streak, days, progress, installed, review',
  })
  summary(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(tzSchema)) query: z.infer<typeof tzSchema>,
  ): Promise<LearnSummary> {
    return this.playgrounds.summary(user.userId, query.tz);
  }

  @Get('today')
  @ApiOperation({
    summary: "Learn's day for the phone: routine, plugins, due review, readiness, totals",
  })
  today(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(tzSchema)) query: z.infer<typeof tzSchema>,
  ): Promise<LearnToday> {
    return this.playgrounds.today(user.userId, query.tz);
  }

  @Put('goal')
  @ApiOperation({ summary: "Set Learn's daily goal in minutes" })
  async goal(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(goalSchema)) body: z.infer<typeof goalSchema>,
  ): Promise<{ minutes: number }> {
    return { minutes: await this.playgrounds.setGoalMinutes(user.userId, body.minutes) };
  }

  @Get('catalogue')
  @ApiOperation({
    summary: 'The plugin registry: every plugin, its latest version, dependency packs and sizes',
  })
  catalogue(): Promise<RegistryView> {
    return this.playgrounds.catalogue();
  }

  @Get('installed')
  @ApiOperation({ summary: 'Installed plugins; null means the built-ins (none chosen yet)' })
  installed(@CurrentUser() user: AuthenticatedUser): Promise<InstalledPluginView[] | null> {
    return this.playgrounds.installed(user.userId);
  }

  @Post('installed/:pluginId')
  @ApiOperation({
    summary: "Install a plugin, or update it to the registry's latest version (progress is kept)",
  })
  install(
    @CurrentUser() user: AuthenticatedUser,
    @Param('pluginId', new ZodValidationPipe(slug)) pluginId: string,
  ): Promise<InstalledPluginView[]> {
    return this.playgrounds.install(user.userId, pluginId);
  }

  @Delete('installed/:pluginId')
  @ApiOperation({ summary: 'Remove a plugin; progress is kept' })
  uninstall(
    @CurrentUser() user: AuthenticatedUser,
    @Param('pluginId', new ZodValidationPipe(slug)) pluginId: string,
  ): Promise<InstalledPluginView[]> {
    return this.playgrounds.uninstall(user.userId, pluginId);
  }

  @Post('mission/swap')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Another daily mission for today ("Give me another one")' })
  swapMission(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(tzSchema)) body: z.infer<typeof tzSchema>,
  ): Promise<{ mission: string | null }> {
    return this.playgrounds.swapMission(user.userId, body.tz);
  }

  @Get('tracks')
  @ApiOperation({
    summary: "Learn tracks of the upcoming interviews: each prep's Learn first as plugin lessons",
  })
  tracks(@CurrentUser() user: AuthenticatedUser): Promise<LearnTrack[]> {
    return this.playgrounds.tracks(user.userId);
  }

  @Get('tracks/:prepId')
  @ApiOperation({ summary: "One interview's Learn track, with its progress" })
  track(
    @CurrentUser() user: AuthenticatedUser,
    @Param('prepId', new ZodValidationPipe(z.string().min(1).max(40))) prepId: string,
  ): Promise<LearnTrack> {
    return this.playgrounds.track(user.userId, prepId);
  }

  @Post(':pluginId/medals/import')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Import medals once from a browser's old localStorage (merged, never lowered)",
  })
  importMedals(
    @CurrentUser() user: AuthenticatedUser,
    @Param('pluginId', new ZodValidationPipe(slug)) pluginId: string,
    @Body(new ZodValidationPipe(importSchema)) body: z.infer<typeof importSchema>,
  ): Promise<{ imported: number; progress: StepProgressView[] }> {
    return this.playgrounds.importMedals(user.userId, pluginId, body.records);
  }

  @Get(':pluginId/progress')
  @ApiOperation({ summary: "One plugin's step progress" })
  progress(
    @CurrentUser() user: AuthenticatedUser,
    @Param('pluginId', new ZodValidationPipe(slug)) pluginId: string,
  ): Promise<StepProgressView[]> {
    return this.playgrounds.progress(user.userId, pluginId);
  }

  @Get(':pluginId/content')
  @ApiOperation({
    summary: "A plugin's lessons for the phone: reading, read-and-predict and interview questions",
  })
  content(@Param('pluginId', new ZodValidationPipe(slug)) pluginId: string): PhoneContent {
    return this.playgrounds.content(pluginId);
  }

  @Post(':pluginId/steps/:lessonId/:stepId/events')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'START, CHECK, HINT, SOLUTION or PASS on a step: progress and the study day',
  })
  event(
    @CurrentUser() user: AuthenticatedUser,
    @Param('pluginId', new ZodValidationPipe(slug)) pluginId: string,
    @Param('lessonId', new ZodValidationPipe(slug)) lessonId: string,
    @Param('stepId', new ZodValidationPipe(slug)) stepId: string,
    @Body(new ZodValidationPipe(eventSchema)) body: z.infer<typeof eventSchema>,
  ): Promise<StepEventReply> {
    return this.playgrounds.recordEvent(user.userId, pluginId, `${lessonId}/${stepId}`, body);
  }
}
