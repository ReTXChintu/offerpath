# Mock interviews (interview prep)

A mock interview is a live, turn-by-turn conversation with an AI interviewer
for one interview prep. It reads the prep's CV, job description and
technologies. It moves through four stages: an introduction with follow-ups,
technology questions, coding (DSA problems when the prep includes DSA), and a
wrap-up. It cross-questions wrong answers and corrects the candidate's
grammar under each answer. At the end it writes a report: an overall score and
verdict, each question with what was said and what would have been better,
and language feedback.

AI runs like the rest of interview prep (`UserAiRouter`): Claude on the user's
desktop first, the user's own OpenAI key when the desktop is offline. Turns
use the fast model, the report uses the reasoning model.

A mock interview is typed (`TEXT`) or spoken (`VOICE`, [Voice mode](#voice-mode)):
the interviewer reads its turns aloud, the user answers out loud with the
camera on, and the report adds "How you came across". Both start from the
[Practice hub](#the-practice-hub).

All routes are under `/api/v1`, need the usual bearer token, and answer
problem details on error (`aiUnavailable` is a 503).

## Interview prep: additions

`PrepInput` (create) gains:

```ts
includeDsa?: boolean; // default false: add DSA questions to the prep and DSA problems to its mock interviews
resume?: { text: string; source: 'upload' | 'profile' | 'pasted'; fileName?: string | null } | null;
```

`PATCH /interview-preps/:id` now also takes `jobDescription`, `technologies`,
`includeDsa` and `resume` (null removes the CV). Changing any of those four
rewrites the plan and questions: practice answers on the old questions are
lost, and the prep comes back `GENERATING`. Company, role and date alone don't.

`PrepView` gains:

```ts
includeDsa: boolean;
resume: { source: 'upload' | 'profile' | 'pasted'; fileName: string | null; chars: number; text: string } | null;
mockInterviews: MockInterviewSummary[]; // newest first
```

`PrepQuestionKind` gains `'DSA'`.

### CV helpers

- `POST /interview-preps/cv/extract`, body `{ fileName: string, contentBase64: string }`.
  It accepts `.pdf`, `.docx`, `.txt` and `.md` files of 4 MB or less, and returns
  `{ text: string, fileName: string, chars: number }`. It answers 400 (validation) when the
  file type isn't supported or no text comes out (a scanned PDF, for example).
  The client shows the text so the user can check it, then sends it as
  `resume` with `source: 'upload'`.
- `GET /interview-preps/cv/profile` returns `{ text: string | null }`: a CV
  written from the user's synced Offerpath profile (profile, experiences and
  projects), or null when there isn't one. It's sent as `resume` with
  `source: 'profile'`.

## Mock interview

```ts
type MockStage = 'INTRO' | 'TECHNICAL' | 'CODING' | 'WRAP_UP';
type MockStatus = 'IN_PROGRESS' | 'REPORTING' | 'COMPLETED' | 'FAILED' | 'ABANDONED';
type TurnKind =
  | 'OPENING' | 'FOLLOW_UP' | 'CROSS_QUESTION' | 'NEW_QUESTION' | 'CODING' | 'CLOSING' // interviewer
  | 'ANSWER'; // candidate

interface LanguageFix { original: string; corrected: string; note: string }

interface CodingProblem {
  title: string;
  statement: string; // markdown
  examples: { input: string; output: string; explanation: string | null }[];
  constraints: string[];
}

interface TurnView {
  id: string;
  order: number;              // 0-based, interleaved
  speaker: 'INTERVIEWER' | 'CANDIDATE';
  stage: MockStage;
  kind: TurnKind;
  text: string;               // what was said (markdown for the interviewer)
  code: string | null;        // candidate: code written for a coding question
  codeLanguage: string | null;
  problem: CodingProblem | null;  // interviewer CODING turns
  // Candidate turns, filled in once the interviewer has replied. ok = nothing to fix.
  language: { ok: boolean; corrections: LanguageFix[] } | null;
  // Candidate turns; only after the interview ends (status COMPLETED), or after
  // each answer in a voice interview with options.feedbackAfterEach. Null before.
  assessment: { verdict: 'STRONG' | 'CORRECT' | 'PARTIAL' | 'WRONG' | 'NO_ANSWER'; note: string } | null;
  delivery: AnswerDelivery | null; // VOICE candidate turns: what the device measured
  createdAt: string;
}

interface MockReport {
  overallScore: number;       // 0-10, one decimal
  verdict: 'STRONG_HIRE' | 'HIRE' | 'LEAN_HIRE' | 'LEAN_NO_HIRE' | 'NO_HIRE';
  summary: string;
  dimensions: {
    name: 'SELF_PRESENTATION' | 'TECHNICAL_DEPTH' | 'PROBLEM_SOLVING' | 'CODING' | 'COMMUNICATION' | 'LANGUAGE';
    score: number;            // 0-10
    comment: string;
  }[];
  // One per question the interviewer asked (follow-ups included), in order.
  // turnOrder is the interviewer turn's `order`; the answer is the next candidate turn.
  questions: {
    turnOrder: number;
    question: string;         // short restatement
    answerSummary: string;
    score: number;            // 0-10
    wentWell: string;
    couldBeBetter: string;
    strongerAnswer: string;   // what a strong answer would have said
  }[];
  language: { score: number; patterns: string[]; note: string };
  strengths: string[];
  improvements: string[];
  nextSteps: string[];
  // VOICE only (null for typed interviews): how the candidate communicated.
  communication?: { clarity: string; structure: string; confidence: string; enthusiasm: string; note: string } | null;
}

interface MockInterviewView {
  id: string;
  prepId: string;
  mode: 'TEXT' | 'VOICE';
  options: MockOptions | null; // VOICE only (see Voice mode)
  delivery: DeliverySummary | null; // VOICE, once the report is written
  status: MockStatus;
  stage: MockStage;
  stages: MockStage[];        // the order shown in the progress bar
  // The last turn is the candidate's: the interviewer is replying (`replying`)
  // or the reply failed (POST .../reply retries it).
  awaitingReply: boolean;
  replying: boolean;
  aiSource: 'desktop' | 'openai' | null;
  turns: TurnView[];
  answered: number;           // candidate turns so far
  report: MockReport | null;  // when COMPLETED
  overallScore: number | null;
  error: string | null;       // why the report or the last reply failed
  startedAt: string;
  endedAt: string | null;
}

interface MockInterviewSummary {
  id: string;
  mode: 'TEXT' | 'VOICE';
  status: MockStatus;
  stage: MockStage;
  overallScore: number | null;
  verdict: MockReport['verdict'] | null;
  answered: number;
  startedAt: string;
  endedAt: string | null;
}
```

### Routes

| Route | Body | Returns |
| --- | --- | --- |
| `POST /interview-preps/:id/mock-interviews` | `{ restart?: boolean, mode?: 'TEXT' \| 'VOICE', options?: Partial<MockOptions> }` | `MockInterviewView`: the prep's interview still in progress **in that mode**, or a new one (a voice one in progress takes the new options). `restart: true` abandons the one in progress first. The opening question is there at once (no AI wait). |
| `GET /mock-interviews` | | `{ interviews: (MockInterviewSummary & { prepId, prepTitle })[] }`, every prep's, newest first (at most 100): the Practice hub's past practice |
| `GET /mock-interviews/:id` | | `MockInterviewView` |
| `POST /mock-interviews/:id/answer` | `{ text?: string, code?: string \| null, codeLanguage?: string \| null, delivery?: AnswerDelivery \| null }` (text ≤ 8000, code ≤ 20000, at least one of them; `delivery` is kept for voice interviews only and refused if it has anything but the numbers and labels below) | `MockInterviewView` with the interviewer's next turn. Synchronous: 5–60 s. 409 when the interview isn't in progress or a reply is already pending. 503 `aiUnavailable` when no AI is reachable or the call fails: the answer **is saved** (`awaitingReply: true`); retry with `reply`. |
| `POST /mock-interviews/:id/voice` | | `{ clientSecret, expiresAt, model, voice, url }`: voice mode's natural voice (below). 409 for a typed interview, 503 without an OpenAI key or when OpenAI refuses |
| `POST /mock-interviews/:id/reply` | | `MockInterviewView`: retries the interviewer's reply to the last answer. Same errors. |
| `POST /mock-interviews/:id/finish` | | `MockInterviewView` with status `REPORTING`: ends the interview early and writes the report in the background. |
| `POST /mock-interviews/:id/report` | | `MockInterviewView`: writes a `FAILED` report again. |
| `DELETE /mock-interviews/:id` | | 204 |

The interviewer also ends the interview itself: its `CLOSING` turn moves the
interview to `REPORTING`. While it is `REPORTING`, poll `GET` every 4 seconds
(or refresh on the hub's `changed` frame for `interview_preps`). When the report
is ready, the phone gets a notification:
`kind: 'MOCK_INTERVIEW_REPORT_READY'`, `linkPage: 'mock-interview'`, `linkId: <interview id>`.
A report waiting for an offline desktop starts when it comes back online.

## Stages

The server holds the interviewer to a budget and tells it when to move on:

- **Intro:** "tell me about yourself", then up to two follow-ups on what was said and on the CV.
- **Technical:** four main questions from the JD, technologies and CV. Each can have up to two follow-ups, and a wrong answer gets a cross-question.
- **Coding:** two DSA problems when `includeDsa` is on, otherwise one practical coding task in the role's stack. Then follow-ups on complexity and edge cases.
- **Wrap-up:** "any questions for me?", then `CLOSING`.

Stages only move forward. After 30 answers the interview closes regardless.

## The Practice hub

**Interviews → Practice** (`/interviews/practice` on the desktop and the web;
`/interview-practice` redirects) is the one place to practise speaking. An
interview's workspace has the same start on its **Practice** tab, with the
interview fixed. Two questions, then talk:

1. **Who asks the questions?** Four cards, each saying what it needs:
   - **Offerpath AI**: the voice mock interview below, with the camera.
   - **A WhatsApp or Teams call**: practice call (`docs/practice-call.md`,
     Windows desktop only); its hard rule is unchanged: feedback only after
     your own answer.
   - **A friend, by link**: the practice room (`docs/practice-room.md`). It
     is disabled with "Needs the HTTPS address" while the server has no
     `PRACTICE_ROOM_PUBLIC_URL` (`GET /practice-rooms/ready` → `publicUrl`),
     and "Coming in the next update" in an app without the room route.
   - **The same room**: live practice (`docs/live-practice.md`).
2. **How long?** 5, 15 or 30 minutes (15 by default), and **Questions from**
   (an interview prep, or general practice). The length goes to the voice mock
   interview as `options.minutes`, which sets how many questions it asks
   (`mock-pacing.ts`): 5 minutes is an introduction, two technical questions
   with one follow-up, no coding, and a wrap-up (closes after 6 answers); 15 is
   three technical questions and one coding task (15 answers); 30 is the full
   interview (30 answers). The session shows the time left. A friend sets the
   pace in the other ways, so they only say "about N questions".

The address keeps the choices: `?prepId=`, `?with=ai|call|link|room` and
`?minutes=5|15|30`. `/live-practice` and `/practice-call` redirect with
`with=room` and `with=call`.

**Recent reports**: every mock interview, practice call, practice room and
live-practice session in one table, newest first (when, who asked, for what,
the score), each opening its report.

### One report shape

Every way to practise ends in the same report
(`packages/learn/src/features/practice-report/`): for each question, your
own answer, the score out of 10 (`ScoreChip`), the answer corrected line by
line (`CorrectionRows`: ✓ covered, ~ said better, ✗ missed), the stronger
answer behind **Show a stronger answer**, and for voice answers how it came
across (pace, filler words, the pause before answering, length, eye
contact). An answer under 6 says Review brings its topic back
(`docs/interview-prep.md`, "Weak answers go to Review"). Mock interviews,
practice call and practice room reviews and the workspace's graded questions
all use it. The practice call's report shows only after the call, as before:
nothing about a question appears before the user has answered it.

A session, a call, "Your voice" and a mock interview keep their own
addresses. A mock interview's "Back to the interview" opens its workspace's
Practice tab. `?with=partner` (the old "With a partner") opens the hub with
nothing chosen.

The phone is unchanged: it shows mock interviews (a voice one as its
transcript and report) and live practice as before. Voice mode is desktop and
web only.

## Voice mode

A voice mock interview is the same interviewer (stages, follow-ups,
cross-questions, the report, the `UserAiRouter`, Claude on the desktop first)
spoken aloud, with the camera on. It feels like a real video interview: no
feedback during it unless the setup asks for it.

```ts
interface MockOptions {
  feedbackAfterEach: boolean; // default false: language fixes and the judgement after each answer
  nudges: boolean;            // default false: a quiet "Look at the camera", at most one every 30 s
  naturalVoice: boolean;      // default false: OpenAI's voice on the user's key instead of the system's
  camera: boolean;            // default true: body-language coaching on the device
  minutes: 5 | 15 | 30 | null; // default null (the full interview): the hub's "How long?" 
  recording: boolean;         // default false: a recording kept on this computer only
}
```

### The turns

`packages/learn/src/lib/voice-interview/controller.ts` (`VoiceTurnController`):

1. A new interviewer turn is **read aloud** and shown as **captions** (with
   **Repeat**). Markdown and code are left out of what is spoken.
2. The microphone **listens** (`MediaRecorder`, the browser's echo cancelling
   and noise suppression on). The answer ends after **~2 s of quiet** that
   follows at least 0.6 s of speech (`silence.ts`, which learns the room's
   quiet level first), or on **Done answering**, or after 5 minutes. During a
   coding question quiet never ends it: the user presses Done answering and
   the code in the editor goes with the words.
3. The recording is written down by interview prep's transcription
   (`POST /interview-preps/speech/transcribe`, the user's OpenAI key), told to
   keep filler words and given the question for its vocabulary. The audio
   isn't kept.
4. The words, any code and the answer's **delivery** go to `answer`. While
   the interviewer thinks, a calm "Thinking…". A failed transcription keeps
   the recording for Try again (or the answer can be typed); a failed send
   is retried; a 503 leaves the saved answer to the page's Retry.
5. The interviewer's `CLOSING` turn is spoken, then the report is written.

The interviewer is told the interview is spoken (`SPOKEN_INTERVIEW_RULES`):
plain spoken sentences under ~90 words, a coding problem only introduced
(its card is on screen), and transcription slips not corrected.

### The voice

- **Default: the system's own voice** in the webview (`speechSynthesis`),
  preferring a natural English voice (Edge and WebView2's "… Online
  (Natural)", then neural ones, then any English voice). No AI provider.
  An online voice that fails without the internet falls back to a voice on
  the computer, so the voice works offline.
- **Optional "Natural voice (uses your OpenAI key)".** OpenAI's speech
  endpoint and its tts models (`gpt-4o-mini-tts`, `tts-1`, `tts-1-hd`) shut
  down on 2027-01-06, and OpenAI points new work at Realtime. So the API
  mints a short-lived secret for a **speak-only Realtime session**
  (`POST /mock-interviews/:id/voice`: `OPENAI_VOICE_MODEL`, default
  `gpt-realtime-2.1-mini`; `OPENAI_VOICE`, default `marin`; audio output
  only, PCM 24 kHz, no turn detection, instructions to say each line word
  for word). The page sends each line as an out-of-band `response.create`
  (`conversation: "none"`, `output_modalities: ["audio"]`, the line as the
  only input) and plays `response.output_audio.delta`. Any failure switches
  to the system voice for the rest of the interview and says so.

### Body language and delivery, on the device

**The video never leaves the computer.** MediaPipe Tasks Vision
(`@mediapipe/tasks-vision` 1.5, Apache-2.0) runs Face Landmarker and Pose
Landmarker (lite) in the page, as WebAssembly served from the app's own
origin (`apps/*/src/vision.ts`). The models come from the API once
(`GET /downloads/vision-models`, `…/:name/file`; the server fetches each from
Google's MediaPipe storage the first time and keeps it only when its pinned
sha256 matches), are checked against their sha256 on the device and kept in
the Cache API. MediaPipe's own usage logging (to `odml.pa.googleapis.com`) is
answered locally and never sent; the desktop's CSP blocks it too. Only
numbers and short labels are stored, and the API's schema for them is
strict: anything else is refused. The setup screen and the page say so.

`lib/voice-interview/body-metrics.ts`, four times a second:

- **Eye contact**: the head's yaw and pitch (from the face's transformation
  matrix) within 14° of the calibration, and the irises within 0.16 of their
  calibrated place between the eye corners.
- **Posture**: from the shoulders, ears and nose. Slouching when the ears
  drop below 80% of their calibrated height above the shoulders (in shoulder
  widths); leaning when the shoulders tilt (0.12), the head moves sideways
  off them (0.25), or they look much nearer or farther (×0.8–1.3). Away
  without shoulders in the picture.
- **Calibration**: three seconds at the start, "Sit the way you'd sit in an
  interview, and look at the camera".
- **Fidgeting**: head and shoulder movement over 0.06 shoulder widths per
  sample; a stretch of a second or more is one restless moment. A wrist or
  index finger within 0.55 shoulder widths of the nose is a face touch.
- **Expression**: smiling when the mouth's smile blendshapes average 0.4 or
  more; the longest stretch without a smile is noted gently.
- **Framing and light**: the face's box centred and 13–50% of the width;
  once a second a 32×24 brightness grid: too dark under 50/255, backlit when
  the face is much darker than a bright background. The grid is thrown away.

From the transcript and the microphone (`speech-metrics.ts`, `silence.ts`):
words, **pace** (words a minute over the speaking time), **filler words**
("um", "uh", "like" only as a filler, "basically", "actually", "you know",
"I mean"), the **pause before answering**, the longest pause inside, and the
answer's length.

Each answer's measures go with it (`AnswerDelivery`: the numbers above, the
camera's percentages, counts, the most common framing and light, and a
one-a-second timeline of posture, eye contact and restlessness). **Live
hints** (off by default) look at the last 6 s while the user answers and say
one short thing at most every 30 s.

### The report: "How you came across"

When the report is written the API adds up every answer's delivery
(`apps/api/src/modules/interview-prep/domain/delivery.ts`: sample-weighted
percentages, totals, the commonest issues), works out **three tips** in plain
words (the clearest problems first, then what went well), and gives the
grader the measures overall and per answer. The grader writes a
**communication** note: clarity, structure (STAR where it applies),
confidence and enthusiasm, about interview communication and never the
person's character, treating the camera's measures as rough hints.

The report shows eye contact, sitting upright, smiling, restless moments,
pace, filler words, the pause before answering and answer length; the
posture and eye-contact timeline answer by answer; the tips; the
communication note; and under each question that answer's own line. With
"Save the recording on this computer" the camera and microphone are recorded
during the interview (about 4 MB a minute) and kept in this app's IndexedDB
on this computer, never uploaded; the report plays it back with a jump to
each answer, and Delete recording removes it.

### Data

`mock_interviews.mode` (`TEXT`/`VOICE`), `options` (JSONB) and `delivery`
(JSONB, the summary); `mock_interview_turns.delivery` (JSONB, one answer's).
Numbers and short labels only, scoped by user like the rest of the row.
Migration `20261224300000_voice_mock_interview`.

### Code

- API: `application/mock-interview.service.ts` (`mode`, `options`,
  `voicePass`, `list`), `domain/delivery.ts`; `downloads/application/vision-models.service.ts`.
- AI: `packages/ai/src/agents/mock-interview.agent.ts` (`spoken`,
  `SPOKEN_INTERVIEW_RULES`, `communication`).
- Pages: `packages/learn/src/features/practice-hub/`,
  `features/voice-interview/` (setup, the live page, the report section);
  logic in `lib/voice-interview/`.
- The hub and the shared report: `features/practice-hub/PracticeHub.tsx`
  (`PracticeHub`, `PracticeStart`, `PastPracticeList`),
  `features/practice-report/` (`report.ts` maps each mode, `PracticeReport`);
  the workspace in `features/interview-workspace/`. API:
  `domain/mock-pacing.ts` (lengths), `application/weak-answers.service.ts`.
- Hosts: `apps/desktop` and `apps/web` route `/interview-practice` and the
  redirects, and serve MediaPipe's WebAssembly (`src/vision.ts`). The
  desktop's webview may use the camera on the app's own pages (`lib.rs`), and
  its CSP allows `blob:` media for the local recording.

### Still to confirm for real

Not tested here: they need a camera, a microphone and real interviews.

- MediaPipe in WebView2 and in the browser: the WebAssembly loader under the
  desktop's CSP, the GPU delegate (it falls back to the CPU), and how much
  CPU four looks a second cost on a laptop.
- The camera permission in WebView2 (the app allows it on its own pages;
  Windows' camera privacy switch still applies).
- Which `speechSynthesis` voices WebView2 offers on the user's Windows, and
  how the natural voice sounds through a Realtime session reading lines.
- Real interview timing: 2 s of quiet to end an answer, the room-noise
  learning, and the transcription keeping filler words.
- Whether the thresholds feel right: eye contact (14°, iris 0.16), slouching
  (80%), leaning, restlessness (0.06), smiling (0.4), framing and light.
