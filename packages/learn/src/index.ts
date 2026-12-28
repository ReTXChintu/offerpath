/**
 * @offerpath/learn: the learning side of Offerpath (roadmap, concepts and the
 * tutor, practice, recall, interviews, progress, onboarding, the learning
 * settings) from ForgeRoutine's web app, plus Today, on @offerpath/ui.
 *
 * The transport and navigation are injected through <LearnProvider>; import
 * `@offerpath/learn/styles.css` once, after `@offerpath/ui/styles.css`.
 */
export {
  LearnLink,
  LearnProvider,
  exercisePath,
  learnPaths,
  workspaceTab,
  WORKSPACE_TABS,
  type PracticeMinutes,
  type WorkspaceTab,
  useApi,
  useLearnNavigate,
  useLearnNavigator,
  useSurface,
  type ApiRequest,
  type LearnNavigator,
} from './context';
export {
  ApiError,
  createFetchClient,
  isAiUnavailable,
  type FetchClientOptions,
  type LearnClient,
  type RequestOptions,
} from './lib/api';
export { copyText, randomId } from './lib/browser';
export * from './lib/queries';
export * from './lib/plan';
export * from './lib/day';
export * from './lib/interview-prep';
export * from './lib/calendar';
export * from './lib/assistant';
export {
  countdown,
  formatWhen,
  isoToLocalInputs,
  localDateTimeToIso,
  toOffsetIso,
} from './lib/when';
export {
  AI_OFFLINE_MESSAGE,
  AiOfflineNotice,
  RequestError,
  describeError,
} from './components/AiOffline';
export { Assistant } from './components/Assistant';
export {
  AssistantButton,
  AssistantProvider,
  useAssistant,
  useAssistantScreen,
} from './components/OfferpathAssistant';
export { CodeBlock } from './components/CodeBlock';
export { InlineMarkdown, Markdown } from './components/Markdown';
export { SessionClock } from './components/SessionClock';

// Pages
export { ChallengeList } from './features/challenges/ChallengeList';
export { ChallengeWorkspace } from './features/challenges/ChallengeWorkspace';
export { ConceptView } from './features/concepts/ConceptView';
export { ExerciseWorkspace } from './features/exercise/ExerciseWorkspace';
export { InterviewGuide } from './features/interview/InterviewGuide';
export { InterviewSession } from './features/interview/InterviewSession';
export { Onboarding } from './features/onboarding/Onboarding';
export { ProjectWorkspace } from './features/project/ProjectWorkspace';
export { RoadmapPage } from './features/roadmap/RoadmapView';
export { Technologies } from './features/technologies/Technologies';
export { TechnologyView } from './features/technologies/TechnologyView';
export { RoutineSection } from './features/routine/RoutineSection';
export { PracticePage } from './features/practice/PracticePage';
export { ProgressPage } from './features/progress/ProgressPage';
export { FunnelPanel, type FunnelCounts } from './features/progress/FunnelPanel';
export { LearningSettings, GoalEditor } from './features/settings/Settings';
export { AiFallbackSettings } from './features/settings/AiFallback';
export { CalendarPage } from './features/calendar/CalendarPage';
export { ComingUp, dueNotifications } from './features/calendar/ComingUp';
export { draftToInput, type EventDraft } from './features/calendar/EventDialog';
export { InterviewPrepList } from './features/interview-prep/PrepList';
export {
  PrepCreate,
  validatePrepDraft,
  type CvDraft,
  type PrepDraft,
} from './features/interview-prep/PrepCreate';
// One real interview's workspace (docs/interview-prep.md); PrepDetail is its old name.
export {
  InterviewWorkspace,
  PrepDetail,
  bestAnswers,
} from './features/interview-workspace/InterviewWorkspace';
export {
  MockInterviewPage,
  INTERVIEWER_UNAVAILABLE,
} from './features/interview-prep/MockInterview';
export { UpcomingPreps } from './features/interview-prep/UpcomingPreps';
export { AI_SOURCE_MESSAGE } from './features/interview-prep/shared';
// Live practice with a partner (docs/live-practice.md).
export { LivePracticeList } from './features/live-practice/LivePracticeList';
export { LivePracticeSession } from './features/live-practice/LivePracticeSession';
export { VoiceSetupPage } from './features/live-practice/VoiceSetup';
export { PractiseLiveButton } from './features/live-practice/PractiseLiveButton';
export { LiveDepsProvider, type LiveDeps } from './features/live-practice/deps';
export * from './lib/live-practice';
export { canListen, MIC_CONSTRAINTS } from './lib/live/mic';
export { realtimeProtocols } from './lib/live/realtime';
// Practice call with a friend over WhatsApp or Teams (docs/practice-call.md).
export { PracticeCallList } from './features/practice-call/PracticeCallList';
export { PracticeCallPage } from './features/practice-call/PracticeCallPage';
export { PractiseOnCallButton } from './features/practice-call/PractiseOnCallButton';
export { PracticeCallDepsProvider, type PracticeCallDeps } from './features/practice-call/deps';
export * from './lib/practice-call';
export {
  FakeCallAudio,
  SIDE_TAG,
  untagChunk,
  type CallAudioCapture,
} from './lib/practice-call/audio';
export type { CallSide } from './lib/practice-call/turns';
// Practice: every way to practise an interview (docs/mock-interview.md).
export {
  PastPracticeList,
  PracticeHub,
  PracticeStart,
  PractiseButton,
  mergePastPractice,
  type PastPractice,
} from './features/practice-hub/PracticeHub';
// Every way to practise ends in the same report (docs/mock-interview.md).
export { PracticeReport, ReportItem } from './features/practice-report/PracticeReport';
export * from './features/practice-report/report';
export { hubSearch, PRACTICE_REDIRECTS } from './features/practice-hub/routes';
export { PracticeCallSetup } from './features/practice-call/PracticeCallList';
export { LivePracticeSetup } from './features/live-practice/LivePracticeList';
// Voice mock interviews: the interviewer speaks, the camera coaches on the device.
export {
  VoiceInterviewDepsProvider,
  type VoiceInterviewDeps,
} from './features/voice-interview/deps';
export { VoiceInterviewSetup } from './features/voice-interview/VoiceInterviewSetup';
export type { PracticeChoice } from './context';
export * from './lib/voice-interview/types';
export type { VisionWasm } from './lib/voice-interview/vision';
// Practice room with a friend (docs/practice-room.md).
export { PracticeRoomList } from './features/practice-room/PracticeRoomList';
export { PracticeRoomPage } from './features/practice-room/PracticeRoomPage';
export { PractiseRoomButton } from './features/practice-room/PractiseRoomButton';
export { GuestRoom, GUEST_NOTICE } from './features/practice-room/GuestRoom';
export { RoomDepsProvider, type RoomDeps } from './features/practice-room/deps';
export {
  guestApi,
  roomApi,
  tokenFromHash,
  type RoomView,
  type RoomSummary,
  type RoomExchange,
} from './lib/practice-room/api';
export { MissionCard } from './features/mission/MissionCard';
export { MissionRedirect } from './features/mission/MissionRedirect';
export { TodayPage, MorningSetting } from './features/today/TodayPage';
export { StartMyDay } from './features/today/StartMyDay';
export { DayBar } from './features/today/DayBar';
export {
  DesktopWaitingPanel,
  DesktopWaitingButton,
  useDesktopWaiting,
  useCancelWaiting,
  type WaitingItem,
  type WaitingView,
} from './features/today/DesktopWaiting';
export {
  useMorningReminder,
  morningDue,
  morningMessage,
  readMorningTime,
  MORNING_TIMES,
  type MorningTime,
} from './features/today/morning';
export { DesktopOfflineStrip } from './features/today/DesktopOfflineStrip';
// The new Learn: playground plugins (docs/learn.md).
export { LearnHome } from './features/learn/LearnHome';
export { LearnPluginPage } from './features/learn/PluginPage';
export { LearnPluginsPage } from './features/learn/PluginsPage';
export { LearnPathPage } from './features/learn/PathPage';
export { LearnProgressPage } from './features/learn/ProgressPage';
export { TodayLearnCard } from './features/learn/TodayLearnCard';
export { LearnStepPage } from './features/learn/StepPage';
export { LearnDepsProvider, type LearnDeps } from './features/learn/deps';
// Learn tracks: an interview's "Learn first" as Learn lessons (docs/learn.md).
// The interview workspace embeds LearnTrackPanel in its "Learn first" tab.
export { LearnTrackPanel, LearnTrackPage, trackLine } from './features/learn/LearnTrack';
export {
  interviewReadiness,
  trackOf,
  useHelps,
  useInterviewReadiness,
  useLearnTrack,
  useLearnTracks,
} from './features/learn/tracks';
// One Review queue for every mistake (docs/learn.md "The Review queue").
export { ReviewPage, ReviewCardPlayer } from './features/review/ReviewPage';
export { reviewKeys, useReviewQueue } from './features/review/data';
// Learn's Node helper, for the desktop's client (docs/learn.md).
export type {
  InstallProgress,
  LocalPluginView,
  NodeHelperStatus,
  NodeHost,
} from '@offerpath/playgrounds';
