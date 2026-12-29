/**
 * The hunt's domain types, from Job Hunter's `packages/types`. These mirror
 * the Rust structs in `crates/offerpath-core/src/domain` (serde camelCase)
 * exactly.
 */

export type RemotePreference = 'ANY' | 'REMOTE' | 'HYBRID' | 'ONSITE';
export type RelocationPreference = 'NOT_SPECIFIED' | 'YES' | 'NO' | 'MAYBE';
export type EmploymentType = 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'FREELANCE' | 'INTERNSHIP';
export type ResumeFormat = 'PDF' | 'DOCX';

export interface PersonalInfo {
  name: string;
  email: string;
  phone: string;
  location: string;
  linkedin: string;
  github: string;
  portfolio: string;
  currentTitle: string;
}

export interface SalaryPreference {
  minimum: number | null;
  maximum: number | null;
  currency: string;
  period: string;
}

export interface CareerPreferences {
  targetRoles: string[];
  preferredLocations: string[];
  remotePreference: RemotePreference;
  hybridAcceptable: boolean;
  relocation: RelocationPreference;
  minimumExperienceYears: number | null;
  salary: SalaryPreference;
  employmentTypes: EmploymentType[];
  noticePeriod: string;
  notes: string;
}

export interface SkillGroups {
  frontend: string[];
  backend: string[];
  database: string[];
  devops: string[];
  cloud: string[];
  testing: string[];
  other: string[];
}

export interface Education {
  id: string;
  institution: string;
  degree: string;
  field: string;
  startDate: string;
  endDate: string;
  grade: string;
  description: string;
}

export interface Certification {
  id: string;
  name: string;
  issuer: string;
  date: string;
  url: string;
}

export interface MasterResumeRef {
  id: string;
  originalFileName: string;
  storedPath: string;
  textPath: string;
  format: ResumeFormat;
  importedAt: string;
  textChars: number;
}

export interface CandidateProfile {
  id: string;
  userId: string;
  personal: PersonalInfo;
  preferences: CareerPreferences;
  skills: SkillGroups;
  education: Education[];
  certifications: Certification[];
  achievements: string[];
  languages: string[];
  masterResume: MasterResumeRef | null;
  summary: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProfileCompleteness {
  ready: boolean;
  missing: string[];
  hasMasterResume: boolean;
}

export interface Experience {
  id: string;
  userId: string;
  company: string;
  role: string;
  location: string;
  startDate: string;
  endDate: string | null;
  description: string;
  technologies: string[];
  achievements: string[];
  projects: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Project {
  id: string;
  userId: string;
  experienceId: string | null;
  name: string;
  description: string;
  role: string;
  technologies: string[];
  responsibilities: string[];
  achievements: string[];
  url: string;
  createdAt: string;
  updatedAt: string;
}

// ---- jobs -----------------------------------------------------------------

export type JobStatus =
  | 'DISCOVERED'
  | 'ANALYZED'
  | 'NOT_RELEVANT'
  | 'SHORTLISTED'
  | 'READY_FOR_REVIEW'
  | 'APPROVED'
  | 'APPLYING'
  | 'APPLIED'
  | 'MANUAL_ACTION_REQUIRED'
  | 'WAITING_FOR_USER'
  | 'REJECTED'
  | 'INTERVIEW'
  | 'OFFER'
  | 'WITHDRAWN';

export interface JobSource {
  platform: string;
  url: string;
  sourceJobId: string | null;
}

export interface Job {
  id: string;
  userId: string;
  discoveredAt: string;
  postedAt: string | null;
  source: string;
  sourceJobId: string | null;
  url: string;
  canonicalUrl: string | null;
  company: string;
  title: string;
  location: string;
  employmentType: string | null;
  remote: string | null;
  salary: string | null;
  seniority: string | null;
  description: string;
  requirements: string[];
  responsibilities: string[];
  skills: string[];
  sources: JobSource[];
  status: JobStatus;
  runId: string | null;
  analysisId: string | null;
  applicationId: string | null;
  saved: boolean;
  detailsComplete: boolean;
  /** Set for postings that ask for the resume by email; the application is sent from Gmail. */
  applyEmail: string | null;
  contactName: string | null;
  dedupKey: string;
  createdAt: string;
  updatedAt: string;
}

export interface JobAnalysis {
  id: string;
  jobId: string;
  userId: string;
  relevant: boolean;
  matchScore: number;
  matchedSkills: string[];
  missingSkills: string[];
  requiredExperienceMet: boolean;
  seniorityMatch: boolean;
  locationMatch: boolean;
  employmentTypeMatch: boolean;
  salaryAssessment: string;
  requiredQualifications: string[];
  niceToHave: string[];
  concerns: string[];
  importantKeywords: string[];
  summary: string;
  /** Set when the hunt looks abroad: who the job accepts, and what that means. */
  target?: JobTarget | null;
  runId: string | null;
  createdAt: string;
  updatedAt: string;
}

export type JobGroup = 'REMOTE_ABROAD' | 'RELOCATION' | 'HOME';

/** Where a job stands against the countries the candidate wants to work in. */
export interface JobTarget {
  group: JobGroup | null;
  country: string;
  /** GO: open to the candidate. REVIEW: prepared, waits for the user. HOLD: not
   * prepared by itself. DROP: not possible. */
  decision: 'GO' | 'REVIEW' | 'HOLD' | 'DROP';
  reason: string;
  sponsorship: 'OFFERED' | 'NOT_OFFERED' | 'UNSTATED';
  /** On the country's public list of visa sponsors (UK and Netherlands). */
  sponsorRegister: 'LISTED' | 'POSSIBLE' | 'NOT_FOUND' | null;
  /** The posting's own words. */
  evidence: string;
}

// ---- resumes ------------------------------------------------------------------

export interface ResumeContact {
  name: string;
  email: string;
  phone: string;
  location: string;
  linkedin: string;
  github: string;
  portfolio: string;
}

export interface ResumeSkillSection {
  name: string;
  items: string[];
}

export interface ResumeExperience {
  company: string;
  role: string;
  location: string;
  startDate: string;
  endDate: string;
  bullets: string[];
}

export interface ResumeProject {
  name: string;
  description: string;
  technologies: string[];
  bullets: string[];
  url: string;
}

export interface ResumeEducation {
  institution: string;
  degree: string;
  field: string;
  startDate: string;
  endDate: string;
  grade: string;
}

export interface ResumeDocument {
  contact: ResumeContact;
  headline: string;
  summary: string;
  skills: ResumeSkillSection[];
  experience: ResumeExperience[];
  projects: ResumeProject[];
  education: ResumeEducation[];
  certifications: string[];
  achievements: string[];
  languages: string[];
}

export type AtsStatus = 'PASS' | 'REVISE' | 'FAIL';

export interface AtsValidation {
  status: AtsStatus;
  keywordCoverage: number;
  missingKeywords: string[];
  unsupportedClaims: string[];
  missingRequirements: string[];
  formattingIssues: string[];
  notes: string;
  iteration: number;
}

export type ResumeKind = 'MASTER' | 'GENERATED';

export interface Resume {
  id: string;
  userId: string;
  kind: ResumeKind;
  jobId: string | null;
  company: string;
  jobTitle: string;
  version: number;
  label: string;
  docxPath: string | null;
  pdfPath: string | null;
  htmlPath: string | null;
  jsonPath: string | null;
  content: ResumeDocument | null;
  validation: AtsValidation | null;
  runId: string | null;
  userEdited: boolean;
  /** Set when the files were deleted after applying; they can be re-created. */
  filesDeletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CoverLetter {
  id: string;
  userId: string;
  jobId: string;
  resumeId: string | null;
  version: number;
  text: string;
  docxPath: string | null;
  pdfPath: string | null;
  txtPath: string | null;
  userEdited: boolean;
  filesDeletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

// ---- applications ---------------------------------------------------------------

export type ApplicationStatus =
  | 'DISCOVERED'
  | 'ANALYZED'
  | 'SHORTLISTED'
  | 'READY_FOR_REVIEW'
  | 'APPROVED'
  | 'APPLYING'
  | 'APPLIED'
  | 'MANUAL_ACTION_REQUIRED'
  | 'WAITING_FOR_USER'
  | 'REJECTED'
  | 'INTERVIEW'
  | 'OFFER'
  | 'WITHDRAWN';

export type AnswerSource = 'KNOWN' | 'USER' | 'PROFILE' | 'SKIPPED';

export interface ApplicationAnswer {
  question: string;
  answer: string;
  source: AnswerSource;
}

export interface PendingQuestion {
  id: string;
  question: string;
  fieldType: string;
  options: string[];
  required: boolean;
  context: string;
}

export interface StatusChange {
  status: ApplicationStatus;
  at: string;
  reason: string;
}

export interface Application {
  id: string;
  userId: string;
  jobId: string;
  status: ApplicationStatus;
  resumeId: string | null;
  coverLetterId: string | null;
  applicationUrl: string;
  source: string;
  notes: string;
  answers: ApplicationAnswer[];
  pendingQuestions: PendingQuestion[];
  statusHistory: StatusChange[];
  potentialIssues: string[];
  approvedAt: string | null;
  appliedAt: string | null;
  failureReason: string | null;
  evidence: string | null;
  /**
   * The receipt: a screenshot of the page that showed the confirmation, on
   * the desktop (`read_receipt_image` shows it). Absent before the run sent it.
   */
  evidenceScreenshot?: string | null;
  claudeSessionId: string | null;
  runId: string | null;
  manualCompleted: boolean;
  /** Employers' replies found in Gmail (inbox or spam). */
  replies: EmailReply[];
  /** Saved as a Gmail draft for the user to review and send (shared jobs). */
  emailDraftedAt: string | null;
  /** The email as the user edited it when approving; null: built from the cover letter. */
  email?: ApplicationEmail | null;
  /** Interviews the user recorded for this application, oldest first. */
  interviews: Interview[];
  createdAt: string;
  updatedAt: string;
}

export type InterviewMode = 'PHONE' | 'VIDEO' | 'ON_SITE' | 'OTHER';

/** An interview the user was called for, recorded by hand. */
export interface Interview {
  id: string;
  /** When it takes place, if known. */
  scheduledAt: string | null;
  mode: InterviewMode | '';
  /** "HR screening", "Technical round 2", ... */
  round: string;
  /** Who called or who interviews. */
  contact: string;
  notes: string;
  recordedAt: string;
}

/** What the user fills in to record an interview. */
export interface InterviewInput {
  scheduledAt?: string | null;
  mode?: InterviewMode | '';
  round?: string;
  contact?: string;
  notes?: string;
}

/** A dated interview with the application it belongs to (dashboard). */
export interface InterviewItem {
  applicationId: string;
  jobTitle: string;
  company: string;
  interview: Interview;
}

export type ReplyKind =
  | 'INTERVIEW'
  | 'ASSESSMENT'
  | 'QUESTION'
  | 'OFFER'
  | 'REJECTION'
  | 'ACKNOWLEDGEMENT'
  /** The employer says the application isn't finished or isn't on file. */
  | 'INCOMPLETE'
  | 'OTHER';

/** An employer's email about an application, found in Gmail by the inbox check. */
export interface EmailReply {
  id: string;
  from: string;
  subject: string;
  receivedAt: string;
  folder: 'INBOX' | 'SPAM' | string;
  kind: ReplyKind | string;
  summary: string;
  foundAt: string;
}

export interface AnswerRecord {
  id: string;
  userId: string;
  question: string;
  normalizedQuestion: string;
  answer: string;
  category: string;
  timesUsed: number;
  createdAt: string;
  updatedAt: string;
}

// ---- agent -------------------------------------------------------------------------

export type AgentState =
  | 'IDLE'
  | 'INITIALIZING'
  | 'DISCOVERING'
  | 'EXTRACTING'
  | 'DEDUPLICATING'
  | 'ANALYZING'
  | 'PREPARING_APPLICATIONS'
  | 'WAITING_FOR_APPROVAL'
  | 'APPLYING'
  | 'UPDATING_PROFILE'
  | 'CHECKING_INBOX'
  | 'COMPLETED'
  | 'FAILED'
  | 'MANUAL_ACTION_REQUIRED'
  | 'WAITING_FOR_USER'
  | 'PAUSED'
  | 'STOPPING';

export type EventLevel = 'INFO' | 'SUCCESS' | 'WARN' | 'ERROR';

export interface AgentEvent {
  id: string;
  runId: string;
  at: string;
  level: EventLevel;
  kind: string;
  message: string;
  data: unknown;
}

export interface RunStats {
  jobsDiscovered: number;
  jobsNew: number;
  duplicatesRemoved: number;
  jobsAnalyzed: number;
  relevant: number;
  awaitingApproval: number;
  approved: number;
  applied: number;
  manualAction: number;
  errors: number;
  claudeCostUsd: number;
}

export type RunKind =
  | 'JOB_HUNT'
  | 'APPLICATION'
  | 'RESUME_GENERATION'
  | 'ANALYSIS'
  | 'PROFILE_SYNC'
  | 'INBOX_CHECK'
  | 'SHARED_JOB'
  | 'JOB_LINK'
  | 'COMPANY_SCAN'
  | 'REFERRAL_PACK';

export interface AgentRun {
  id: string;
  userId: string;
  kind: RunKind;
  state: AgentState;
  startedAt: string;
  finishedAt: string | null;
  stats: RunStats;
  currentActivity: string | null;
  progress: number | null;
  error: string | null;
  mock: boolean;
  sources: string[];
  /** A search that only found and scored jobs, preparing no applications. */
  discoverOnly: boolean;
  /** Prepared applications for jobs found earlier, without searching. */
  prepareOnly: boolean;
  jobIds: string[];
  applicationId: string | null;
  updatedAt: string;
}

export interface AgentStatus {
  state: AgentState;
  runId: string | null;
  runKind: RunKind | null;
  currentActivity: string | null;
  progress: number | null;
  stats: RunStats;
  startedAt: string | null;
  error: string | null;
  mock: boolean;
  paused: boolean;
  /** Tasks waiting for the agent to be free. */
  queued: number;
  /**
   * Auto-apply's rules as the desktop has them (read-only on the web and the
   * phone; only the desktop's settings screen changes them). Absent from
   * older desktops.
   */
  autoApply?: { on: boolean; minScore: number; dailyCap: number };
}

/** One unit of agent work, as the start commands take it. */
export type AgentTask =
  | { kind: 'JOB_HUNT'; discoverOnly?: boolean; prepareOnly?: boolean; sources?: string[] }
  | { kind: 'APPLICATION'; applicationId: string; resume?: boolean; simulate?: string | null }
  | { kind: 'ANALYZE_JOB'; jobId: string }
  | { kind: 'GENERATE_RESUME'; jobId: string }
  | { kind: 'PROFILE_SYNC'; platform: string; resume?: boolean; answers?: ApplicationAnswer[] }
  | { kind: 'JOB_LINK'; url: string; applyNow?: boolean }
  | { kind: 'SHARED_JOB'; text: string; files?: string[]; draftEmail?: boolean }
  | { kind: 'INBOX_CHECK' }
  | {
      kind: 'COMPANY_SCAN';
      url: string;
      company?: string;
      locations?: string[];
      keywords?: string[];
    }
  | { kind: 'REFERRAL_PACK'; scanId: string; perJob?: boolean; friendName?: string | null };

/** Work waiting for the agent; runs by itself, in order, once the agent is free. */
export interface QueuedTask {
  id: string;
  userId: string;
  task: AgentTask;
  title: string;
  requestedAt: string;
  updatedAt: string;
}

/** How a start request ended: running now, or waiting its turn. */
export interface Submission {
  run: AgentRun | null;
  queued: QueuedTask | null;
  /** 1-based place in the queue when queued. */
  position: number;
}

// ---- settings / status ---------------------------------------------------------------

export interface JobSourceConfig {
  platform: string;
  enabled: boolean;
}

export interface ResumeSettings {
  generateCoverLetter: boolean;
  atsMaxIterations: number;
  minimumKeywordCoverage: number;
  generatePdf: boolean;
  generateDocx: boolean;
  /** Delete an application's generated files once it's sent (content is kept). */
  deleteFilesAfterApplied: boolean;
}

export interface BrowserSettings {
  chromePath: string | null;
  keepTabsOpen: boolean;
}

export interface ClaudeSettings {
  cliPath: string | null;
  model: string | null;
  maxBudgetUsdPerCall: number;
  maxTurnsBrowser: number;
  timeoutSeconds: number;
}

export interface RemoteSettings {
  relayUrl: string;
  accountEmail: string;
  deviceId: string | null;
  deviceName: string;
}

/** Non-secret configuration for the self-hosted `@job-hunter/backend`
 * connection (see `apps/backend`, `docs/backend.md`). The device token
 * itself lives in the OS credential store, never here. */
export interface BackendSettings {
  backendUrl: string;
  accountEmail: string;
  deviceId: string | null;
  deviceName: string;
}

export interface AppSettings {
  jobSources: JobSourceConfig[];
  maxJobsPerSource: number;
  maxApplicationsPerRun: number;
  /** AUTO_ABOVE_SCORE: hunts approve browser applications at or above
   * `autoApply.minScore` themselves, at most `autoApply.dailyCap` a day. */
  approvalMode: ApprovalMode;
  autoApply: AutoApplySettings;
  recencyDays: number;
  resume: ResumeSettings;
  browser: BrowserSettings;
  claude: ClaudeSettings;
  mockMode: boolean;
  setupCompleted: boolean;
  minimumMatchScore: number;
  remote: RemoteSettings;
  backend: BackendSettings;
  /** Hours between Gmail checks for employers' replies (inbox and spam); 0 = off. */
  inboxCheckHours: number;
  profileSync: ProfileSyncSettings;
  /** Telegram channels/groups the "Telegram" source scans (`@name` or t.me links). */
  telegramChannels: string[];
  /** Companies whose own careers sites the "Company careers" source searches. */
  targetCompanies: TargetCompany[];
  targeting: TargetingSettings;
  /** Apply on the employer's own site when it lists the same job. */
  applyOnCompanySite: boolean;
}

/** Where the candidate wants to work (see `TargetingEditor`). */
export interface TargetingSettings {
  enabled: boolean;
  homeCountry: string;
  /** Countries they may work in without a sponsored visa. */
  workRights: string[];
  home: boolean;
  remoteAbroad: boolean;
  remoteRegions: string[];
  remoteExpectedPayUsd: number | null;
  relocation: boolean;
  relocationCountries: RelocationCountry[];
  /** Percent of the prepared applications each group gets. */
  shares: { remoteAbroad: number; relocation: number; home: number };
}

export interface RelocationCountry {
  country: string;
  enabled: boolean;
  /** Lowest pay a sponsored visa allows; 0 = don't check. */
  minimumPay: number;
  currency: string;
  period: 'YEAR' | 'MONTH';
  /** Given when a form asks; null = ask the user. */
  expectedPay: number | null;
}

export type ApprovalMode = 'REVIEW_REQUIRED' | 'AUTO_ABOVE_SCORE';

export interface AutoApplySettings {
  /** Lowest match score approved without the user (60-100). */
  minScore: number;
  /** Most automatic approvals per day (1-50). */
  dailyCap: number;
}

/** A company whose careers site is searched directly. */
export interface TargetCompany {
  name: string;
  /** Its job search page; Claude finds the official one if it moved. */
  careersUrl: string;
  enabled: boolean;
}

/** When job-site profiles that fell behind update without clicking Update. */
export type ProfileSyncMode = 'NIGHTLY' | 'ASK' | 'IMMEDIATE' | 'OFF';

export interface ProfileSyncSettings {
  mode: ProfileSyncMode;
  /** Local hour (0-23); nightly updates start only in the 6 hours after it. */
  nightlyHour: number;
}

export interface ClaudeStatus {
  installed: boolean;
  path: string | null;
  version: string | null;
  authenticated: boolean;
  authMethod: string | null;
  account: string | null;
  subscription: string | null;
  error: string | null;
}

export interface ChromeStatus {
  installed: boolean;
  path: string | null;
  version: string | null;
  extensionInstalled: boolean;
  extensionVersion: string | null;
  profilesChecked: string[];
  error: string | null;
}

/** A Chrome profile that asks to be the one Offerpath uses. */
export interface PairingRequest {
  installId: string;
  /** The profile's Google account; empty when it has none. */
  email: string;
  /** Also shown in the extension, so the user approves the right one. */
  code: string;
}

/** Offerpath's own Chrome extension. */
export interface BrowserStatus {
  listening: boolean;
  paired: { email: string; installId: string } | null;
  connected: boolean;
  extensionVersion: string | null;
  latestVersion: string;
  requests: PairingRequest[];
  /** The folder to load in chrome://extensions. */
  folder: string;
}

export interface SyncStatus {
  configured: boolean;
  connected: boolean;
  pending: number;
  lastSyncAt: string | null;
  lastError: string | null;
  target: string | null;
  syncing: boolean;
}

export interface SetupStatus {
  claude: ClaudeStatus;
  chrome: ChromeStatus;
  browser: BrowserStatus;
  backend: SyncStatus;
  profile: ProfileCompleteness;
  mockMode: boolean;
  setupCompleted: boolean;
  dataDir: string;
}

export type LogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';

export interface LogEntry {
  id: string;
  at: string;
  level: LogLevel;
  target: string;
  message: string;
}

export interface UserFacingError {
  code: string;
  message: string;
  details: string | null;
  recoverable: boolean;
}

// ---- composite views returned by the backend ------------------------------------------

export interface JobListItem {
  job: Job;
  analysis: JobAnalysis | null;
  applicationStatus: ApplicationStatus | null;
}

export interface JobDetail {
  job: Job;
  analysis: JobAnalysis | null;
  application: Application | null;
  resume: Resume | null;
  coverLetter: CoverLetter | null;
  resumes: Resume[];
}

export interface ApplicationListItem {
  application: Application;
  job: Job;
  analysis: JobAnalysis | null;
}

/** An application email: one recipient, a subject and a plain-text body. */
export interface ApplicationEmail {
  to: string;
  subject: string;
  body: string;
}

export interface ApplicationDetail {
  application: Application;
  job: Job;
  analysis: JobAnalysis | null;
  resume: Resume | null;
  coverLetter: CoverLetter | null;
  /** For a job applied to by email: exactly what approving sends. */
  email?: ApplicationEmail | null;
}

export interface DashboardCounts {
  jobsDiscovered: number;
  relevant: number;
  awaitingApproval: number;
  approved: number;
  applied: number;
  manualAction: number;
  waitingForUser: number;
  interviews: number;
  rejected: number;
  offers: number;
}

export interface Dashboard {
  today: DashboardCounts;
  total: DashboardCounts;
  latestJobs: JobListItem[];
  recentApplications: ApplicationListItem[];
  pendingActions: ApplicationListItem[];
  /** Interviews with a date from now on, soonest first. */
  upcomingInterviews: InterviewItem[];
  lastRun: AgentRun | null;
  agent: AgentStatus;
  sync: SyncStatus;
}

// ---- job-site profiles ---------------------------------------------------------------

export type PlatformSyncStatus =
  'NEVER_SYNCED' | 'SYNCING' | 'SYNCED' | 'NEEDS_INPUT' | 'MANUAL_ACTION_REQUIRED' | 'FAILED';

export interface PlatformProfile {
  id: string;
  userId: string;
  platform: string;
  status: PlatformSyncStatus;
  autoSync: boolean;
  profileUrl: string;
  lastSyncedAt: string | null;
  lastAttemptAt: string | null;
  syncedHash: string | null;
  syncedProjectNames: string[];
  changes: string[];
  skipped: string[];
  message: string;
  pendingQuestions: PendingQuestion[];
  runId: string | null;
  /** Session of an update that stopped part-way; "Resume" continues it. */
  resumeSessionId: string | null;
  /** Set by "Update all now": runs as soon as the agent is free. */
  queuedAt: string | null;
  announcedHash: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Mirrors `agent::profile_sync::PlatformProfileView`. */
export interface PlatformProfileView {
  profile: PlatformProfile;
  outOfDate: boolean;
}

export interface ProjectPick {
  projectId: string;
  selected: boolean;
  reason: string;
}

export interface PublishingPlan {
  id: string;
  userId: string;
  featuredProjectIds: string[];
  picks: ProjectPick[];
  confirmedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

// ---- notifications -------------------------------------------------------------------

export interface Notification {
  id: string;
  userId: string;
  level: EventLevel;
  /** JOB_HUNT_FINISHED, JOB_HUNT_FAILED, APPLICATION_NEEDS_INPUT, APPLICATION_MANUAL_ACTION,
   * APPLICATION_SUBMITTED, PROFILE_UPDATED, PROFILE_NEEDS_INPUT, PROFILE_MANUAL_ACTION, PROFILE_UPDATE_FAILED */
  kind: string;
  title: string;
  body: string;
  /** "applications" | "application" (with linkId) | "job-sites" | "jobs" | "agent" */
  linkPage: string;
  linkId: string | null;
  read: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface JobHuntOptions {
  discoverOnly?: boolean;
  prepareOnly?: boolean;
  sources?: string[];
}

// ---- mobile companion app (relay) -----------------------------------------------------

export interface RemoteStatus {
  configured: boolean;
  connected: boolean;
  relayUrl: string;
  accountEmail: string;
  deviceName: string;
  lastError: string | null;
}

export interface RemoteDevice {
  id: string;
  name: string;
  kind: 'desktop' | 'mobile';
  platform: string;
  createdAt: string;
  lastSeenAt: string | null;
  online: boolean;
}

export interface PairingCode {
  code: string;
  expiresAt: string;
}

// ---- Company scan (docs/company-scan.md) -----------------------------------------------

/** The applicant-tracking system behind a careers page. */
export type CareersSystem =
  | 'ORACLE'
  | 'WORKDAY'
  | 'GREENHOUSE'
  | 'LEVER'
  | 'SMART_RECRUITERS'
  | 'SUCCESS_FACTORS'
  | 'ICIMS'
  | 'OTHER';

export type ScanStatus = 'RUNNING' | 'SCORED' | 'PACKING' | 'READY' | 'FAILED';
export type RequirementStatus = 'MET' | 'PARTLY' | 'NOT_MET';
export type ScanVerdict = 'FIT' | 'NOT_A_FIT' | 'UNSCORED';

export interface ScanFilters {
  locations: string[];
  keywords: string[];
}

export interface RequirementCheck {
  text: string;
  mustHave: boolean;
  status: RequirementStatus;
  /** Words from the user's own profile that show it; empty when not met. */
  evidence: string;
  note: string;
}

export interface ScannedJob {
  /** The site's own job id. */
  id: string;
  title: string;
  location: string;
  country: string;
  postedAt: string | null;
  workplace: string | null;
  department: string | null;
  url: string;
  description: string;
  verdict: ScanVerdict;
  /** 0-100, computed from the requirements by the core. */
  score: number | null;
  requirements: RequirementCheck[];
  pullsUp: string[];
  pullsDown: string[];
  gaps: string[];
  reason: string | null;
  abroad: string | null;
}

export interface GapLink {
  gap: string;
  pluginId: string | null;
  pluginTitle: string | null;
  available: boolean;
  jobs: number;
  text: string;
}

export interface PackResume {
  resumeId: string;
  jobIds: string[];
  label: string;
  pdfPath: string | null;
  docxPath: string | null;
}

export interface ReferralPack {
  note: string;
  friendName: string | null;
  perJob: boolean;
  resumes: PackResume[];
  gaps: GapLink[];
  problems: string[];
  createdAt: string;
}

/** One company scan. It never applies: it is a shortlist and a referral pack. */
export interface CompanyScan {
  id: string;
  userId: string;
  company: string;
  url: string;
  system: CareersSystem;
  filters: ScanFilters;
  status: ScanStatus;
  error: string | null;
  jobsFound: number;
  outsideLocations: number;
  jobs: ScannedJob[];
  chosenIds: string[];
  pack: ReferralPack | null;
  runId: string | null;
  createdAt: string;
  updatedAt: string;
}

/** What the user asks to scan. */
export interface CompanyScanInput {
  url: string;
  company?: string;
  locations?: string[];
  keywords?: string[];
}
