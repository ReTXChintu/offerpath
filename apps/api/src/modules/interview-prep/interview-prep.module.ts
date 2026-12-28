import { Module } from '@nestjs/common';

import { PlaygroundsModule } from '../playgrounds/playgrounds.module.js';
import { SyncModule } from '../sync/sync.module.js';
import { TechnologiesModule } from '../technologies/technologies.module.js';

import { AutoPrepService } from './application/auto-prep.service.js';
import { CvService } from './application/cv.service.js';
import { InterviewPrepService } from './application/interview-prep.service.js';
import { LivePracticeService } from './application/live-practice.service.js';
import { MockInterviewService } from './application/mock-interview.service.js';
import { SpeechService } from './application/speech.service.js';
import { WeakAnswersService } from './application/weak-answers.service.js';
import { InterviewPrepController } from './http/interview-prep.controller.js';
import { LivePracticeController } from './http/live-practice.controller.js';
import { MockInterviewController } from './http/mock-interview.controller.js';

/**
 * Preparing for a real interview: a job description or technologies, a CV
 * and a date in; a plan, likely questions, graded practice and live mock
 * interviews out; live practice with a partner. Every interview recorded on
 * an application gets its prep by itself (`AutoPrepService`). AI on the desktop first,
 * the user's OpenAI key as the fallback; live practice is OpenAI only.
 */
@Module({
  imports: [SyncModule, TechnologiesModule, PlaygroundsModule],
  controllers: [InterviewPrepController, MockInterviewController, LivePracticeController],
  providers: [
    InterviewPrepService,
    AutoPrepService,
    MockInterviewService,
    LivePracticeService,
    CvService,
    SpeechService,
    WeakAnswersService,
  ],
  exports: [InterviewPrepService, WeakAnswersService],
})
export class InterviewPrepModule {}
