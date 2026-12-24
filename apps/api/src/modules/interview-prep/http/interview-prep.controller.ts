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
  InterviewPrepService,
  type ReadInDepthTarget,
  type PrepQuestionView,
  type PrepView,
} from '../application/interview-prep.service.js';
import { CvService, type ExtractedCv } from '../application/cv.service.js';
import { SpeechService } from '../application/speech.service.js';
import { mockOptionsSchema } from '../domain/delivery.js';
import {
  MockInterviewService,
  type MockInterviewView,
} from '../application/mock-interview.service.js';
import { UserAiRouter, type UserAiSource } from '../../ai/application/user-ai.router.js';

const when = z
  .string()
  .datetime({ offset: true, message: 'Use an ISO date-time, e.g. 2026-11-03T10:30:00+05:30' });

const resumeSchema = z
  .object({
    text: z.string().trim().max(40_000),
    source: z.enum(['upload', 'profile', 'pasted']),
    fileName: z.string().trim().max(200).nullish(),
  })
  .nullish();

const createSchema = z.object({
  company: z.string().trim().max(120).nullish(),
  role: z.string().trim().max(120).nullish(),
  jobDescription: z.string().trim().max(20_000).nullish(),
  technologies: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  includeDsa: z.boolean().optional(),
  resume: resumeSchema,
  scheduledAt: when,
});

const updateSchema = z.object({
  company: z.string().trim().max(120).nullish(),
  role: z.string().trim().max(120).nullish(),
  jobDescription: z.string().trim().max(20_000).nullish(),
  technologies: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  includeDsa: z.boolean().optional(),
  resume: resumeSchema,
  scheduledAt: when.optional(),
});

const extractSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  // 4 MB of file is about 5.6 MB of base64.
  contentBase64: z.string().min(1).max(5_700_000),
});

const startMockSchema = z.object({
  restart: z.boolean().optional(),
  /** VOICE: spoken, with the camera's coaching on the device (docs/mock-interview.md). */
  mode: z.enum(['TEXT', 'VOICE']).optional(),
  options: mockOptionsSchema.optional(),
});

const answerSchema = z.object({ answer: z.string().trim().min(1).max(6_000) });

const markLessonSchema = z.object({ learned: z.boolean() });
const transcribeSchema = z.object({
  audioBase64: z.string().min(1).max(5_600_000),
  mimeType: z.string().trim().min(1).max(80),
  context: z.string().max(2_000).nullish(),
});
const readInDepthSchema = z.object({
  technologyId: z.string().min(1).max(64).optional(),
  pluginId: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]*$/)
    .max(60)
    .optional(),
});
const lessonQuestionsSchema = z.object({ count: z.number().int().min(1).max(10).optional() });

@ApiTags('interview-prep')
@Controller('interview-preps')
@UseGuards(JwtAuthGuard)
export class InterviewPrepController {
  constructor(
    private readonly preps: InterviewPrepService,
    private readonly ai: UserAiRouter,
    private readonly cv: CvService,
    private readonly mocks: MockInterviewService,
    private readonly speechService: SpeechService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Interviews being prepared for, soonest first' })
  async list(@CurrentUser() user: AuthenticatedUser): Promise<{ preps: PrepView[] }> {
    return { preps: await this.preps.list(user.userId) };
  }

  @Get('ai')
  @ApiOperation({ summary: 'Where prep AI would run right now: desktop, openai, or nowhere' })
  async ai_(@CurrentUser() user: AuthenticatedUser): Promise<{ source: UserAiSource | null }> {
    return { source: await this.ai.canRun(user.userId) };
  }

  @Get('speech')
  @ApiOperation({ summary: 'Whether a spoken answer can be written down (an OpenAI key is saved)' })
  async speech(@CurrentUser() user: AuthenticatedUser): Promise<{ available: boolean }> {
    return { available: await this.speechService.available(user.userId) };
  }

  @Post('speech/transcribe')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'A recorded answer to text, with your OpenAI key; the audio is not kept',
  })
  transcribe(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(transcribeSchema)) body: z.infer<typeof transcribeSchema>,
  ): Promise<{ text: string }> {
    return this.speechService.transcribe(user.userId, body);
  }

  @Post('cv/extract')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'The text of an uploaded CV (PDF, DOCX, TXT or MD, up to 4 MB)' })
  extractCv(
    @Body(new ZodValidationPipe(extractSchema)) body: z.infer<typeof extractSchema>,
  ): Promise<ExtractedCv> {
    return this.cv.extract(body.fileName, body.contentBase64);
  }

  @Get('cv/profile')
  @ApiOperation({ summary: 'A CV written from the synced Offerpath profile, or null' })
  async profileCv(@CurrentUser() user: AuthenticatedUser): Promise<{ text: string | null }> {
    return { text: await this.cv.fromProfile(user.userId) };
  }

  @Post()
  @ApiOperation({ summary: 'Prepare for an interview from a job description and/or technologies' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createSchema)) body: z.infer<typeof createSchema>,
  ): Promise<PrepView> {
    return this.preps.create(user.userId, body);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string): Promise<PrepView> {
    return this.preps.get(user.userId, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateSchema)) body: z.infer<typeof updateSchema>,
  ): Promise<PrepView> {
    return this.preps.update(user.userId, id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string): Promise<void> {
    return this.preps.remove(user.userId, id);
  }

  @Post(':id/mock-interviews')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'The mock interview in progress for this prep, or a new one (restart abandons it)',
  })
  startMock(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(startMockSchema)) body: z.infer<typeof startMockSchema>,
  ): Promise<MockInterviewView> {
    return this.mocks.start(
      user.userId,
      id,
      body.restart ?? false,
      body.mode ?? 'TEXT',
      body.options,
    );
  }

  @Post(':id/regenerate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Write the plan and questions again' })
  regenerate(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string): Promise<PrepView> {
    return this.preps.regenerate(user.userId, id);
  }

  @Post(':id/fit')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Write how you fit the job again, from its description and your CV' })
  rewriteFit(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string): Promise<PrepView> {
    return this.preps.rewriteFit(user.userId, id);
  }

  @Post(':id/basics')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Write the company brief and the introduction, project and HR questions again',
  })
  rewriteBasics(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<PrepView> {
    return this.preps.rewriteBasics(user.userId, id);
  }

  @Post(':id/lessons')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List what to learn first again, from the job description' })
  rewriteTopics(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<PrepView> {
    return this.preps.rewriteTopics(user.userId, id);
  }

  @Post(':id/lessons/:lessonId/write')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Write one lesson; it comes back WRITING and READY follows' })
  writeLesson(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('lessonId') lessonId: string,
  ): Promise<PrepView> {
    return this.preps.startLesson(user.userId, id, lessonId);
  }

  @Post(':id/lessons/:lessonId/questions')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Write (more) practice questions for a lesson's section" })
  writeLessonQuestions(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('lessonId') lessonId: string,
    @Body(new ZodValidationPipe(lessonQuestionsSchema)) body: z.infer<typeof lessonQuestionsSchema>,
  ): Promise<PrepView> {
    return this.preps.startLessonQuestions(user.userId, id, lessonId, body.count ?? 6);
  }

  @Post(':id/lessons/:lessonId/read-in-depth')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Where to read the lesson in depth: a matching Learn plugin lesson, else its technology',
  })
  readInDepth(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('lessonId') lessonId: string,
    @Body(new ZodValidationPipe(readInDepthSchema)) body: z.infer<typeof readInDepthSchema>,
  ): Promise<ReadInDepthTarget> {
    return this.preps.readInDepth(user.userId, id, lessonId, body.technologyId, body.pluginId);
  }

  @Patch(':id/lessons/:lessonId')
  @ApiOperation({ summary: 'Mark a lesson learned, or not' })
  markLesson(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('lessonId') lessonId: string,
    @Body(new ZodValidationPipe(markLessonSchema)) body: z.infer<typeof markLessonSchema>,
  ): Promise<PrepView> {
    return this.preps.markLesson(user.userId, id, lessonId, body.learned);
  }

  @Post(':id/questions/:questionId/answer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Answer a practice question; AI grades it against the key points' })
  answer(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('questionId') questionId: string,
    @Body(new ZodValidationPipe(answerSchema)) body: z.infer<typeof answerSchema>,
  ): Promise<PrepQuestionView> {
    return this.preps.answer(user.userId, id, questionId, body.answer);
  }
}
