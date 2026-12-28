import Editor from '@monaco-editor/react';
import { Alert, Badge, BulletList, Button, Icon, Panel, Select, Textarea } from '@offerpath/ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { describeError } from '../../components/AiOffline';
import { Markdown } from '../../components/Markdown';
import { useApi, useLearnClient } from '../../context';
import {
  mockVoicePass,
  useAnswerMockInterview,
  useRetryMockReply,
  useTranscribe,
  type MockInterviewView,
  type PrepView,
} from '../../lib/interview-prep';
import { nudge, summarizeCamera } from '../../lib/voice-interview/body-metrics';
import {
  VoiceTurnController,
  type AnswerRecorder,
  type InterviewerVoice,
  type VoiceState,
} from '../../lib/voice-interview/controller';
import { blobToBase64 } from '../../lib/voice-interview/recorder';
import { InterviewRecorder, recordingStore } from '../../lib/voice-interview/recording-store';
import { DEFAULT_MOCK_OPTIONS } from '../../lib/voice-interview/types';
import { BodyLanguageTracker } from '../../lib/voice-interview/vision';
import { OpenAIVoice } from '../../lib/voice-interview/voices';
import {
  CODE_LANGUAGES,
  CodingProblemCard,
  defaultCodeLanguage,
  InterviewStatusNotice,
  LanguageFeedback,
  mockErrorMessage,
} from '../interview-prep/MockInterview';
import { stageLabel } from '../interview-prep/shared';

import { useVoiceInterviewDeps } from './deps';
import { CAMERA_PRIVACY } from './shared';

/** Asks the transcription to keep the filler words (they're measured) and spell tech right. */
export function transcriptionContext(question: string): string {
  return `A spoken job interview answer, written down word for word with fillers: "Umm, so, uh, I think, like, you know..."\nThe question: ${question.slice(0, 260)}`;
}

const PHASE_LABEL: Record<VoiceState['phase'], string> = {
  idle: 'Getting ready',
  speaking: 'Speaking',
  listening: 'Listening',
  transcribing: 'Writing down your answer',
  thinking: 'Thinking…',
  over: 'Finished',
  error: 'Waiting for you',
};

type Setup = 'ready' | 'starting' | 'calibrating' | 'running';

/**
 * A voice mock interview while it runs (docs/mock-interview.md, "Voice
 * mode"): the interviewer's words are spoken and shown as captions, the
 * microphone listens for the answer, and the camera, when on, measures
 * body language on this computer. No feedback during the interview unless
 * the setup asked for it.
 */
export function VoiceConversation({
  interview,
  prep,
}: {
  interview: MockInterviewView;
  prep: PrepView | null;
}) {
  const deps = useVoiceInterviewDeps();
  const api = useApi();
  const client = useLearnClient();
  const answer = useAnswerMockInterview(interview.id);
  const reply = useRetryMockReply(interview.id);
  const transcribe = useTranscribe();
  const options = interview.options ?? DEFAULT_MOCK_OPTIONS;
  const live = interview.status === 'IN_PROGRESS';

  const [setup, setSetup] = useState<Setup>('ready');
  const [voice, setVoice] = useState<VoiceState | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [cameraNote, setCameraNote] = useState<string | null>(null);
  const [modelProgress, setModelProgress] = useState<number | null>(null);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [cameraOn, setCameraOn] = useState(false);
  const [typed, setTyped] = useState('');

  const t0 = useRef(performance.now());
  const now = useCallback(() => performance.now() - t0.current, []);
  const videoRef = useRef<HTMLVideoElement>(null);
  const controller = useRef<VoiceTurnController | null>(null);
  const tracker = useRef<BodyLanguageTracker | null>(null);
  const streams = useRef<MediaStream[]>([]);
  const recording = useRef<InterviewRecorder | null>(null);
  const lastHint = useRef<number | null>(null);

  // Code for a coding question, sent with the spoken answer.
  const lastQuestion = useMemo(
    () =>
      [...interview.turns]
        .sort((a, b) => a.order - b.order)
        .filter((t) => t.speaker === 'INTERVIEWER')
        .pop() ?? null,
    [interview.turns],
  );
  const problem = useMemo(
    () =>
      [...interview.turns]
        .sort((a, b) => a.order - b.order)
        .filter((t) => t.speaker === 'INTERVIEWER' && t.problem)
        .pop() ?? null,
    [interview.turns],
  );
  const coding = lastQuestion?.kind === 'CODING' || interview.stage === 'CODING';
  const [code, setCode] = useState('');
  const [language, setLanguage] = useState<string | null>(null);
  const codeLanguage = language ?? defaultCodeLanguage(prep?.technologies ?? []);
  const codeRef = useRef({ code: '', codeLanguage, coding, sent: '' });
  codeRef.current = { ...codeRef.current, code, codeLanguage, coding };
  const [seenProblem, setSeenProblem] = useState(problem?.id ?? null);
  if ((problem?.id ?? null) !== seenProblem) {
    setSeenProblem(problem?.id ?? null);
    setCode('');
    codeRef.current.sent = '';
  }

  const sendRef = useRef(answer.mutateAsync);
  sendRef.current = answer.mutateAsync;
  const transcribeRef = useRef(transcribe.mutateAsync);
  transcribeRef.current = transcribe.mutateAsync;

  const stopAll = useCallback(() => {
    controller.current?.dispose();
    controller.current = null;
    tracker.current?.dispose();
    tracker.current = null;
    for (const s of streams.current) s.getTracks().forEach((t) => t.stop());
    streams.current = [];
  }, []);

  useEffect(() => stopAll, [stopAll]);

  /** Keeps the recording on this computer when the interview ends. */
  const saveRecording = useCallback(async () => {
    const rec = recording.current;
    recording.current = null;
    if (!rec) return;
    const video = await rec.finish();
    if (video) {
      await recordingStore.save({
        interviewId: interview.id,
        video: video.video,
        mimeType: video.mimeType,
        startedAtMs: rec.startedAtMs,
        savedAt: new Date().toISOString(),
      });
    }
  }, [interview.id]);

  const start = async () => {
    setSetup('starting');
    setMediaError(null);
    let mic: MediaStream;
    try {
      mic = await deps.openMicrophone();
      streams.current.push(mic);
    } catch (error) {
      setMediaError(describeError(error));
      setSetup('ready');
      return;
    }
    const recorder: AnswerRecorder = deps.createRecorder(mic);

    let cam: MediaStream | null = null;
    if (options.camera) {
      try {
        cam = await deps.openCamera();
        streams.current.push(cam);
        setCameraOn(true);
        if (videoRef.current) {
          videoRef.current.srcObject = cam;
          await videoRef.current.play().catch(() => undefined);
        }
      } catch {
        setCameraNote(
          "The camera didn't open, so this interview goes on without body-language coaching. Allow the camera for Offerpath to use it next time.",
        );
      }
    }
    if (cam && deps.visionWasm && videoRef.current) {
      try {
        setModelProgress(0);
        const models = await deps.loadModels(api, client, setModelProgress);
        const detectors = await deps.createDetectors(deps.visionWasm, models);
        tracker.current = new BodyLanguageTracker(detectors, videoRef.current, now);
        setSetup('calibrating');
        await tracker.current.calibrate(3_000);
        tracker.current.start();
        tracker.current.onSample(() => {
          if (
            !options.nudges ||
            controller.current?.current.phase !== 'listening' ||
            !tracker.current
          )
            return;
          const text = nudge(tracker.current.samples, now(), lastHint.current);
          if (text) {
            lastHint.current = now();
            setHint(text);
            setTimeout(() => setHint(null), 6_000);
          }
        });
      } catch (error) {
        setCameraNote(
          `Body-language coaching couldn't start (${describeError(error)}). The interview goes on with voice only.`,
        );
      } finally {
        setModelProgress(null);
      }
    } else if (cam && !deps.visionWasm) {
      setCameraNote(
        'Body-language coaching isn’t available in this app; the camera only shows you.',
      );
    }
    if (options.recording && cam && recordingStore.available()) {
      const rec = new InterviewRecorder();
      if (rec.start(new MediaStream([...cam.getVideoTracks(), ...mic.getAudioTracks()]), now())) {
        recording.current = rec;
      }
    }

    const system = deps.createSystemVoice();
    const speaker: InterviewerVoice = options.naturalVoice
      ? new OpenAIVoice(
          () => mockVoicePass(api, interview.id),
          deps.connect,
          system,
          undefined,
          (reason) =>
            setVoiceNote(
              `The natural voice isn't available (${reason}). Using your computer's voice.`,
            ),
        )
      : system;

    const c = new VoiceTurnController({
      voice: speaker,
      recorder,
      transcribe: async (audio, mimeType, question) =>
        (
          await transcribeRef.current({
            audioBase64: await blobToBase64(audio),
            mimeType,
            context: transcriptionContext(question),
          })
        ).text,
      send: async (input) => {
        if (input.code) codeRef.current.sent = input.code;
        await sendRef.current({
          ...(input.text ? { text: input.text } : {}),
          code: input.code ?? null,
          codeLanguage: input.codeLanguage ?? null,
          delivery: input.delivery,
        });
      },
      camera: tracker.current
        ? (from, to) => {
            const t = tracker.current;
            return t ? summarize(t, from, to) : null;
          }
        : null,
      code: () => {
        const c2 = codeRef.current;
        const fresh = c2.coding && c2.code.trim() && c2.code !== c2.sent ? c2.code : null;
        return { code: fresh, codeLanguage: fresh ? c2.codeLanguage : null };
      },
      autoEnd: () => !codeRef.current.coding,
      now,
      onState: setVoice,
      describeError: mockErrorMessage,
    });
    controller.current = c;
    setSetup('running');
    c.sync(voiceTurns(interview), live);
  };

  // New interviewer turns are spoken as they arrive.
  useEffect(() => {
    controller.current?.sync(voiceTurns(interview), interview.status === 'IN_PROGRESS');
  }, [interview]);

  // The interview is over: keep the recording, close the camera.
  useEffect(() => {
    if (setup === 'running' && voice?.phase === 'over') {
      void saveRecording().finally(() => {
        tracker.current?.stop();
      });
    }
  }, [setup, voice?.phase, saveRecording]);

  const phase = voice?.phase ?? 'idle';
  const lastAnswer = useMemo(
    () =>
      [...interview.turns]
        .sort((a, b) => a.order - b.order)
        .filter((t) => t.speaker === 'CANDIDATE')
        .pop() ?? null,
    [interview.turns],
  );

  if (!deps.canUseMedia()) {
    return (
      <Alert status="warning" title="This page can't use the microphone">
        A voice interview needs the microphone (and the camera for coaching), which a browser allows
        only over HTTPS or in the Offerpath desktop app. Open this interview in the desktop app to
        go on.
      </Alert>
    );
  }

  return (
    <div className="voice-layout">
      <div className="col g4" style={{ minWidth: 0 }}>
        {setup !== 'running' && !live ? null : setup !== 'running' ? (
          <Panel title="Get ready">
            <div className="col g3">
              <div className="t-body">
                Sit the way you’d sit in a real interview, with the light in front of you, and look
                at the camera. Wear headphones if you can. The interviewer speaks first; answer out
                loud, then stop talking for two seconds or press <strong>Done answering</strong>.
              </div>
              {setup === 'calibrating' ? (
                <Alert status="info" title="Checking how you sit">
                  Sit still and look at the camera for three seconds…
                </Alert>
              ) : null}
              {modelProgress !== null && setup !== 'calibrating' ? (
                <div className="t-caption" role="status">
                  Getting the body-language model ready… {Math.round(modelProgress * 100)}%
                </div>
              ) : null}
              {mediaError ? <Alert status="error">{mediaError}</Alert> : null}
              <div>
                <Button
                  variant="primary"
                  icon="mic"
                  loading={setup !== 'ready'}
                  disabled={!live}
                  onClick={() => void start()}
                >
                  {interview.answered > 0 ? 'Go on with the interview' : 'Start the interview'}
                </Button>
              </div>
            </div>
          </Panel>
        ) : (
          <section className="card voice-stage" aria-label="The interviewer">
            <div className="row items-center justify-between g3 wrap">
              <div className="row items-center g3">
                <span className={`voice-orb is-${phase}`} aria-hidden />
                <div>
                  <div className="t-caption">
                    Interviewer · {stageLabel(interview.stage)}
                    {options.minutes ? ` · ${options.minutes} min` : ''}
                  </div>
                  <div className="t-h4" role="status" aria-live="polite">
                    {PHASE_LABEL[phase]}
                  </div>
                </div>
              </div>
              <div className="row items-center g2">
                {options.minutes ? (
                  <TimeLeft startedAt={interview.startedAt} minutes={options.minutes} />
                ) : null}
                <Button
                  size="sm"
                  icon="refresh"
                  disabled={!['listening', 'speaking', 'error'].includes(phase)}
                  onClick={() => void controller.current?.repeat()}
                >
                  Repeat
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  icon="check"
                  disabled={phase !== 'listening'}
                  onClick={() => void controller.current?.done()}
                >
                  Done answering
                </Button>
              </div>
            </div>
            {voice?.caption ? (
              <div className="voice-caption voice-question" aria-label="Captions">
                <Markdown content={voice.caption} />
              </div>
            ) : null}
            {phase === 'listening' ? (
              <div className="t-small">
                {voice?.heard
                  ? 'Listening. Pause for two seconds when you’re done, or press Done answering.'
                  : 'Your turn: answer out loud.'}
              </div>
            ) : null}
            {voice?.answerText && (phase === 'thinking' || phase === 'transcribing') ? (
              <div className="voice-you">
                <div className="t-caption">You said</div>
                <div className="t-small">{voice.answerText}</div>
              </div>
            ) : null}
            {phase === 'error' && voice?.error ? (
              <Alert
                status="warning"
                title="Your answer didn't go through"
                actions={
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => void controller.current?.retry()}
                  >
                    {voice.retry === 'listen' ? 'Answer again' : 'Try again'}
                  </Button>
                }
              >
                {voice.error}
              </Alert>
            ) : null}
            {phase === 'error' && voice?.retry === 'transcribe' ? (
              <div className="col g2">
                <Textarea
                  aria-label="Type your answer instead"
                  rows={3}
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  placeholder="Or type your answer here."
                />
                <div>
                  <Button
                    size="sm"
                    icon="send"
                    disabled={!typed.trim()}
                    onClick={() => {
                      void controller.current?.sendTyped(typed);
                      setTyped('');
                    }}
                  >
                    Send typed answer
                  </Button>
                </div>
              </div>
            ) : null}
            {options.feedbackAfterEach && lastAnswer && phase !== 'thinking' ? (
              <AnswerFeedback turn={lastAnswer} />
            ) : null}
            <div className="t-caption voice-rule">
              {options.feedbackAfterEach
                ? 'Model answers stay hidden until you have answered. Feedback shows after each answer, as you asked.'
                : 'Model answers stay hidden until you have answered. Grammar notes come in the report, not now.'}
            </div>
          </section>
        )}

        {live &&
        interview.awaitingReply &&
        !interview.replying &&
        !answer.isPending &&
        !reply.isPending ? (
          <Alert
            status="warning"
            title="The interviewer did not reply"
            actions={
              <Button
                size="sm"
                variant="primary"
                icon="refresh"
                loading={reply.isPending}
                onClick={() => reply.mutate()}
              >
                Retry
              </Button>
            }
          >
            {reply.error
              ? mockErrorMessage(reply.error)
              : (interview.error ?? 'Your answer is saved. Ask the interviewer to reply again.')}
          </Alert>
        ) : null}

        <InterviewStatusNotice interview={interview} />

        {coding && problem?.problem ? (
          <>
            <CodingProblemCard problem={problem.problem} />
            <div className="card col g2">
              <div className="row items-center justify-between g2 wrap">
                <span className="kv-label">Your code</span>
                <Select
                  size="sm"
                  aria-label="Code language"
                  value={codeLanguage}
                  onChange={(e) => setLanguage(e.target.value)}
                >
                  {CODE_LANGUAGES.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="editor-shell" style={{ height: 300 }}>
                <Editor
                  height="100%"
                  language={codeLanguage}
                  theme="vs-dark"
                  value={code}
                  onChange={(v) => setCode(v ?? '')}
                  options={{
                    fontSize: 13,
                    minimap: { enabled: false },
                    scrollBeyondLastLine: false,
                    quickSuggestions: false,
                    suggestOnTriggerCharacters: false,
                    wordBasedSuggestions: 'off',
                    parameterHints: { enabled: false },
                  }}
                />
              </div>
              <span className="t-caption">
                Talk through your approach while you write. Pauses don’t end your answer here: press
                Done answering to send your words and your code.
              </span>
            </div>
          </>
        ) : null}

        <details className="card voice-transcript">
          <summary>Transcript so far ({interview.turns.length} turns)</summary>
          <ol className="col g2 mt3" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {[...interview.turns]
              .sort((a, b) => a.order - b.order)
              .map((t) => (
                <li key={t.id} className="t-small">
                  <strong>{t.speaker === 'INTERVIEWER' ? 'Interviewer' : 'You'}:</strong>{' '}
                  {t.text || (t.code ? '(code)' : '')}
                </li>
              ))}
          </ol>
        </details>
      </div>

      <aside className="col g4" style={{ minWidth: 0 }} aria-label="You">
        <div className="card col g2">
          <div className="row items-center justify-between g2">
            <span className="t-h4">You</span>
            {options.camera ? (
              <Badge size="sm" variant={tracker.current ? 'success' : 'neutral'} icon="eye">
                {tracker.current ? 'Coaching on' : cameraOn ? 'Camera on' : 'Camera'}
              </Badge>
            ) : (
              <Badge size="sm" variant="neutral">
                Voice only
              </Badge>
            )}
          </div>
          {options.camera ? (
            <div className="voice-video">
              <video ref={videoRef} muted playsInline aria-label="Your camera" />
              {hint ? (
                <div className="voice-hint" role="status">
                  <Icon name="info" size={12} /> {hint}
                </div>
              ) : null}
            </div>
          ) : null}
          {cameraNote ? <div className="t-caption">{cameraNote}</div> : null}
          {voiceNote ? <div className="t-caption">{voiceNote}</div> : null}
          <div className="t-caption">{CAMERA_PRIVACY}</div>
          {options.recording ? (
            <div className="t-caption">
              <Icon name="dot" size={12} /> Recording, kept on this computer only.
            </div>
          ) : null}
        </div>
        <Panel title="So far">
          <div className="t-small">
            {interview.answered} {interview.answered === 1 ? 'answer' : 'answers'} ·{' '}
            {stageLabel(interview.stage)}. Notes are kept for the report.
          </div>
        </Panel>
        <Panel title="Like a real interview">
          <BulletList
            items={[
              'The interviewer speaks; the words also show as captions. Repeat says them again.',
              'Answer out loud. Two seconds of quiet, or Done answering, ends your answer.',
              'The interviewer takes a moment to think, like a real one.',
              options.feedbackAfterEach
                ? 'You asked for feedback after each answer: it shows under the question.'
                : 'No feedback until the end: the report covers every answer and how you came across.',
            ]}
          />
        </Panel>
      </aside>
    </div>
  );
}

/**
 * The time left of the length chosen in the Practice hub. A guide only: the
 * interviewer closes after the questions that length allows.
 */
function TimeLeft({ startedAt, minutes }: { startedAt: string; minutes: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, new Date(startedAt).getTime() + minutes * 60_000 - now);
  const m = Math.floor(left / 60_000);
  const s = Math.floor((left % 60_000) / 1000);
  return (
    <span
      className="voice-time-left"
      aria-label={`${m} minutes ${s} seconds left`}
      title="Time left of the length you chose"
    >
      {String(m).padStart(2, '0')}:{String(s).padStart(2, '0')}
    </span>
  );
}

function summarize(t: BodyLanguageTracker, from: number, to: number) {
  return summarizeCamera(t.samples, from, to);
}

function voiceTurns(interview: MockInterviewView) {
  return [...interview.turns]
    .sort((a, b) => a.order - b.order)
    .map((t) => ({ id: t.id, speaker: t.speaker, text: t.text, kind: t.kind }));
}

/** "Feedback after each answer": the language fixes and how the answer held up. */
function AnswerFeedback({ turn }: { turn: MockInterviewView['turns'][number] }) {
  if (!turn.language && !turn.assessment) return null;
  return (
    <div className="voice-feedback" aria-label="Feedback on your last answer">
      <div className="t-caption mb1">Your last answer</div>
      {turn.assessment ? <div className="t-small mb2">{turn.assessment.note}</div> : null}
      <LanguageFeedback language={turn.language} />
    </div>
  );
}
