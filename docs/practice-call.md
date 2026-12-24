# Practice call

The user practises an interview with a friend over a WhatsApp or Teams video
call. The Offerpath desktop app hears both sides on **separate channels**:

- **the computer's sound** (the default output device, by WASAPI loopback) is
  the friend, the interviewer;
- **the microphone** is the user.

After the user has answered a question, the app shows feedback on **their own
answer**. After the call, a full review. **Desktop only, Windows for now.**
The web app shows past calls and their reviews; the phone has nothing.

Learn → Interview practice → With a partner → "Monitor a WhatsApp or Teams
call" (the Practice hub, `docs/mock-interview.md`), and "Practise" on a ready
prep, which opens the hub with that prep. The old `/practice-call` address
opens the hub with this option chosen; a call keeps `/practice-call/:id`.

## The hard rule: never an answer before the user's own

A tool that hears a Teams call and shows answers before the candidate speaks
would work the same way in a real remote interview, and that's cheating. So
practice call is built so it can't be used like that, and every change must
keep it so:

- **Nothing about a question is shown before the user has answered it**: no
  suggested answer, no key points, no stronger answer, no hint.
- Feedback for a question appears only after the user's own answer is
  complete: at least **~25 real words, or ~10 s of the user's speech**, after
  the question, **then ~2 s of silence** on the microphone (or the friend
  asking the next question). Filler ("um", "okay", "haan") doesn't count.
- If the user says nothing, or only filler, or too little, nothing shows for
  that question during the call. It appears only in the after-call review,
  where an unanswered question says "You didn't answer this" and only there
  gets a stronger answer.
- The feedback card always **starts with the user's own answer** (as
  transcribed). Below it: the score, the line-by-line corrections and the
  stronger answer (theirs, rewritten with the fixes).
- No typed-question box and no "answer this for me" button.
- When a call starts, the page says: "Tell your partner this call is
  transcribed by AI."

Where it's enforced:

- **The desktop** (`packages/learn/src/lib/practice-call/`): `answerReady` in
  `turns.ts` is the only gate, and `PracticeCallController.evaluate` the only
  caller of the one function that makes a card (`save` with `showCard`).
  Tests in `turns.test.ts` and `controller.test.ts` hold the thresholds and
  "no card before an answer".
- **The API** (`apps/api/src/modules/practice-call/`) checks again: while a
  call is on, `POST /practice-calls/:id/exchanges` grades only an answer with
  ~25 real words or ~10 s of speech (`gradableDuringCall`); anything shorter is
  saved without a grade. A strong answer for an unanswered question is written
  only after the call has ended (`writeReview` returns for an active call).
  Tests in `practice-call.service.spec.ts`.

Practice call is not live practice (`docs/live-practice.md`): live practice
answers the interviewer's questions for practising together in one room, on
purpose, and is a separate feature with its own rules.

## How it hears the call

`apps/desktop/src-tauri/src/practice_call.rs`, with `cpal` 0.18 (Windows
only: `[target.'cfg(windows)'.dependencies]`):

- The default **output** device opened as an input: cpal's WASAPI host turns
  that into loopback (`AUDCLNT_STREAMFLAGS_LOOPBACK`). That's what the call
  app plays: the friend.
- The default **input** device: the user. Both are captured in Rust, on one
  clock, so the webview needs no microphone permission. Windows' own
  microphone privacy switch still applies.
- Each side is downmixed to mono, resampled to 24 kHz (linear; averaging the
  input span when shrinking by two or more) and sent as PCM16 little-endian
  chunks of 100 ms over one Tauri channel (`practice_call_start`, raw IPC
  bytes). A chunk's first byte says whose it is: `0` the friend, `1` the user.
- WASAPI loopback delivers nothing while nothing plays. A ticker tops the
  friend's side up with silence once it's 300 ms behind real time, so
  OpenAI's voice detection hears the quiet that ends a turn.
- `practice_call_support` says whether it can run; on macOS and Linux it
  answers "Practice call needs Windows for now".

**Headphones.** The setup tells the user to wear them, so the friend's voice
never reaches the microphone. In software too: a microphone turn that overlaps
the friend's speech for at least half its length, and whose words are at
least 60% the friend's words, is treated as the friend's and left out of the
answer (`isEcho`).

## Transcription and turns

Two channels mean no voiceprint and no diarization. Each side gets its own
**OpenAI Realtime transcription-only session** (GA `type: 'transcription'`),
with a short-lived client secret the API mints from the user's OpenAI key (the
key never leaves the server), as live practice does:

```json
{
  "type": "transcription",
  "audio": {
    "input": {
      "format": { "type": "audio/pcm", "rate": 24000 },
      "transcription": { "model": "gpt-transcribe", "prompt": "A job interview practice call…", "keywords": ["React"] },
      "turn_detection": { "type": "server_vad", "threshold": 0.5, "prefix_padding_ms": 300, "silence_duration_ms": 900 },
      "noise_reduction": { "type": "near_field" }
    }
  }
}
```

- The friend's side has `silence_duration_ms` 700 and no noise reduction (the
  call app's output is clean); the user's has 900 and `near_field`.
- The model is `OPENAI_TRANSCRIBE_MODEL` (default `gpt-transcribe`). OpenAI's
  `gpt-live-transcribe` and `gpt-realtime-whisper` don't take server VAD, so
  with those configured practice call uses `gpt-transcribe`. `keywords` (the
  prep's technologies) go only to the `gpt-transcribe` family, which takes
  them.
- The desktop connects to `wss://api.openai.com/v1/realtime?intent=transcription`
  (no `model` parameter: that would make a conversation session) with the
  `ek_` secret as a WebSocket subprotocol, as live practice does, and streams
  `input_audio_buffer.append`. The audio goes straight to OpenAI.
- It reads `input_audio_buffer.speech_started` / `speech_stopped`
  (`audio_start_ms` / `audio_end_ms`, put on the wall clock from the first
  chunk sent on that connection), and
  `conversation.item.input_audio_transcription.delta` / `.completed` /
  `.failed`, by `item_id`. Completions may arrive out of order.
- A dropped connection is made again with a new pass. Pause closes both and
  Start ("Go on") opens new ones.

**Pairing** (`pairTurns`): all turns in order of when they started. A
friend's turn is a question when its transcript isn't only filler, or, while
it's still being written down, when it's at least 1.5 s long. Consecutive
friend turns are one question; the user's turns after it are the answer,
joined. The friend's "okay" or "mm" in the middle doesn't split an answer.
What the user says before the first question isn't an answer.

## Feedback after each answer

When an answer is ready, the desktop posts `{ question, answer, speechMs }`.
The API saves the exchange and grades it with **interview prep's grader**
(`prepAnswerGraderAgent`'s prompt, word for word: the CV, honesty and
line-by-line rules), through the **PrepAiRouter**: Claude on the user's
desktop first, then the user's OpenAI key. Live practice's "OpenAI only"
doesn't apply here. `practiceCallGraderAgent` adds:

- no written key points: the grader first decides what a strong answer covers
  (3-6 points) for the role and job;
- the prep's job description and technologies, when the call is linked to a
  prep, and its CV (or the synced profile's);
- transcription slips aren't mistakes unless the meaning is wrong;
- a `topic` (one to four words) for the review's weakest topics.

The card shows at once with "Checking your answer…", then the grade. If the
user goes on answering the same question after the card, the answer is sent
again with `exchangeId` and the same card is graded again. If grading fails
(AI offline), the answer is saved and graded in the review.

## After the call

End stops both captures, saves every question (an answer that's ready is
graded; anything else is only saved, with no card), and ends the call. The
API then writes the review in the background:

- answers too short to grade during the call (or whose grading failed) are
  graded;
- each unanswered question gets a strong answer and what it covers
  (`practiceCallStrongAnswerAgent`: the CV only, never invented experience).

The review page shows every question with the user's answer, the score, the
corrections and the stronger answer; "You didn't answer this" plus the
stronger answer for the rest; the average and the weakest topics (below 7/10,
at most three); "Add to the prep" per question when the call is linked to a
prep (the prep's own add-question and answer storage: the answer and its grade
show there as practised); and Delete. While the review is being written it
polls; when the AI was unavailable, "Write the rest" ends the call again,
which writes only what's missing.

## API

All under `/api/v1`, bearer token, problem details on error, scoped by user.

```ts
interface PracticeExchange {
  id: string; order: number; question: string;
  answer: string;              // the user's own words; '' when unanswered
  score: number | null; topic: string | null;
  corrections: { quote: string; problem: string; better: string }[];
  feedback: { covered: string[]; missed: string[]; mistakes: string[]; feedback: string | null; keyPoints?: string[] } | null;
  improvedAnswer: string | null; prepQuestionId: string | null; createdAt: string;
}
interface PracticeCallView {
  id: string; prepId: string | null; title: string; status: 'ACTIVE' | 'ENDED';
  startedAt: string; endedAt: string | null; exchanges: PracticeExchange[];
  summary: { answered: number; unanswered: number; averageScore: number | null;
             weakestTopics: { topic: string; averageScore: number; questions: number }[] };
  reviewPending: boolean;      // being written now
  reviewIncomplete: boolean;   // ended, and grades or strong answers still missing
}
```

| Route | Body | Returns |
| --- | --- | --- |
| `GET /practice-calls/ready` | | `{ ready, reason }`: false without a saved OpenAI key |
| `GET /practice-calls` | | `{ calls: { id, prepId, title, status, startedAt, endedAt, questions, answered, averageScore }[] }`, newest first |
| `POST /practice-calls` | `{ prepId?, title? }` | `PracticeCallView` (201). 400 without an OpenAI key, 404 for another user's prep |
| `GET /practice-calls/:id` | | `PracticeCallView` |
| `POST /practice-calls/:id/transcription` | | `{ friend, you }`, each `{ clientSecret, expiresAt, model, url }`. 409 once ended, 503 with OpenAI's words when it refuses |
| `POST /practice-calls/:id/exchanges` | `{ question (≤ 2000), answer (≤ 8000, may be ''), speechMs?, exchangeId? }` | `{ exchange, gradeError }` (201). 409 once ended |
| `POST /practice-calls/:id/exchanges/:exchangeId/add-to-prep` | | `PracticeExchange` with `prepQuestionId`. 400 without a linked prep; once only |
| `POST /practice-calls/:id/end` | | `PracticeCallView`; again on an ended call writes what's missing |
| `DELETE /practice-calls/:id` | | 204 |

Data: `practice_calls` (`userId`, optional `prepId`, `title`, `status`,
`startedAt`, `endedAt`) and `practice_call_exchanges` (`order`, `question`,
`answer`, `score`, `topic`, `corrections` JSONB, `feedback` JSONB,
`improvedAnswer`, `prepQuestionId`, `createdAt`); migration
`20261224200000_practice_call`.

## Code

- Rust: `apps/desktop/src-tauri/src/practice_call.rs` (`practice_call_support`,
  `practice_call_start`, `practice_call_stop`).
- Desktop: `tauriCallAudio` in `apps/desktop/src/learn.tsx`, the client's
  `callAudio`; routes `/practice-call` and `/practice-call/$callId`.
- Shared pages: `packages/learn/src/features/practice-call/`, logic in
  `packages/learn/src/lib/practice-call/` and `lib/practice-call.ts`.
- API: `apps/api/src/modules/practice-call/`; agents in
  `packages/ai/src/agents/practice-call.agent.ts`.

## Still to confirm with a real call

Not tested here, because they need a real call and a real key:

- WASAPI loopback and microphone capture in the built app (device formats,
  Bluetooth headsets that switch to a hands-free profile during a call, a
  call app playing to a non-default device);
- OpenAI accepting the transcription session as configured (server VAD with
  `gpt-transcribe`, `keywords`, `noise_reduction`), the `intent=transcription`
  URL with an `ek_` secret as a subprotocol, and the `speech_started` /
  `speech_stopped` events and their times in a transcription session;
- how well the thresholds (25 words, 10 s, 2 s of silence) and the echo
  check fit real conversations.
