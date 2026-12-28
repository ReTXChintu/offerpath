import { Module } from '@nestjs/common';

import { ConfigModule } from './infrastructure/config/config.module.js';
import { PrismaModule } from './infrastructure/prisma/prisma.module.js';
import { CacheModule } from './infrastructure/redis/cache.module.js';
import { AiModule } from './modules/ai/ai.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { AssistantModule } from './modules/assistant/assistant.module.js';
import { CalendarModule } from './modules/calendar/calendar.module.js';
import { CompanyScansModule } from './modules/company-scans/company-scans.module.js';
import { ChallengesModule } from './modules/challenges/challenges.module.js';
import { ConceptsModule } from './modules/concepts/concepts.module.js';
import { CurriculumModule } from './modules/curriculum/curriculum.module.js';
import { DesktopWaitingModule } from './modules/desktop-waiting/desktop-waiting.module.js';
import { DevicesModule } from './modules/devices/devices.module.js';
import { DownloadsModule } from './modules/downloads/downloads.module.js';
import { ExercisesModule } from './modules/exercises/exercises.module.js';
import { GenerationModule } from './modules/generation/generation.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { HubModule } from './modules/hub/hub.module.js';
import { InterviewPrepModule } from './modules/interview-prep/interview-prep.module.js';
import { PortfolioModule } from './modules/portfolio/portfolio.module.js';
import { PracticeCallModule } from './modules/practice-call/practice-call.module.js';
import { PracticeRoomModule } from './modules/practice-room/practice-room.module.js';
import { InterviewsModule } from './modules/interviews/interviews.module.js';
import { OnboardingModule } from './modules/onboarding/onboarding.module.js';
import { PlaygroundsModule } from './modules/playgrounds/playgrounds.module.js';
import { ProgressModule } from './modules/progress/progress.module.js';
import { ProjectsModule } from './modules/projects/projects.module.js';
import { RecallModule } from './modules/recall/recall.module.js';
import { RoadmapModule } from './modules/roadmap/roadmap.module.js';
import { RoutinesModule } from './modules/routines/routines.module.js';
import { SessionsModule } from './modules/sessions/sessions.module.js';
import { SettingsModule } from './modules/settings/settings.module.js';
import { SkillsModule } from './modules/skills/skills.module.js';
import { SubmissionsModule } from './modules/submissions/submissions.module.js';
import { SyncModule } from './modules/sync/sync.module.js';
import { TechnologiesModule } from './modules/technologies/technologies.module.js';
import { TodayModule } from './modules/today/today.module.js';

/**
 * A modular monolith (§45.15-16). One deployable process, split by business
 * domain rather than by technical layer.
 */
@Module({
  imports: [
    // Infrastructure (global)
    ConfigModule,
    PrismaModule,
    CacheModule,
    // Before AiModule: AI calls are jobs the hub hands to the user's desktop.
    HubModule,
    SettingsModule,
    AiModule,

    // Domains
    AuthModule,
    CurriculumModule,
    TechnologiesModule,
    ConceptsModule,
    SkillsModule,
    RoadmapModule,
    GenerationModule,
    OnboardingModule,
    SessionsModule,
    ExercisesModule,
    ProjectsModule,
    RecallModule,
    RoutinesModule,
    InterviewsModule,
    ChallengesModule,
    SubmissionsModule,
    ProgressModule,
    HealthModule,

    // From Job Hunter: devices and pairing, the desktop's synced hunt data, app builds
    DevicesModule,
    SyncModule,
    DownloadsModule,

    // The goal and the daily plan across both
    TodayModule,
    DesktopWaitingModule,
    CalendarModule,
    CompanyScansModule,
    AssistantModule,

    // Preparing for a real interview (desktop Claude, OpenAI fallback)
    InterviewPrepModule,
    // Practice interviews with a friend over a call, heard by the desktop
    PracticeCallModule,
    // A practice room with a friend, over WebRTC (docs/practice-room.md)
    PracticeRoomModule,
    PortfolioModule,

    // Learn: playground plugins (docs/learn.md)
    PlaygroundsModule,
  ],
})
export class AppModule {}
