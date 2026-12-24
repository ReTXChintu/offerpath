import { Module } from '@nestjs/common';

import { CvService } from '../interview-prep/application/cv.service.js';
import { InterviewPrepModule } from '../interview-prep/interview-prep.module.js';

import { PracticeCallService } from './application/practice-call.service.js';
import { PracticeCallController } from './http/practice-call.controller.js';

/**
 * Practice call (docs/practice-call.md): a practice interview with a friend
 * over a WhatsApp or Teams call. The desktop hears both sides; this module
 * mints the transcription passes (the user's OpenAI key), grades the user's
 * own answers with interview prep's grader (desktop Claude first, then the
 * OpenAI key) and keeps the calls for the review. Desktop only.
 */
@Module({
  imports: [InterviewPrepModule],
  controllers: [PracticeCallController],
  providers: [PracticeCallService, CvService],
})
export class PracticeCallModule {}
