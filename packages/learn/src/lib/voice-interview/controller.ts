import { SilenceDetector } from './silence';
import { countFillers, countWords, wordsPerMinute } from './speech-metrics';
import type { AnswerDelivery, CameraDelivery } from './types';

/*
 * The turns of a voice mock interview (docs/mock-interview.md, "Voice
 * mode"): the interviewer's words are read aloud, then the microphone
 * listens until the answer ends (about two seconds of quiet, or "Done
 * answering"), the answer is written down by the interview-prep
 * transcription, and it goes to the interviewer with its delivery measures.
 * While the interviewer thinks, a calm "Thinking…". Everything outside
 * (the voice, the microphone, the server) is behind an interface, so tests
 * run it with fakes.
 */

/** Reads the interviewer's words aloud. */
export interface InterviewerVoice {
  /** Resolves when it has finished speaking (or was cancelled). */
  speak(text: string): Promise<void>;
  /** Stops speaking at once. */
  cancel(): void;
  dispose?(): void;
}

/** The microphone for one answer at a time. */
export interface AnswerRecorder {
  /** Starts recording; `onLevel` gets the loudness (RMS, 0-1) many times a second. */
  start(onLevel: (level: number) => void): Promise<void>;
  /** Stops and hands over what was recorded (null when nothing was). */
  stop(): Promise<{ audio: Blob; mimeType: string } | null>;
  /** Stops and throws the recording away. */
  cancel(): void;
  dispose?(): void;
}

/** A turn of the interview, as the page has it. */
export interface VoiceTurn {
  id: string;
  speaker: 'INTERVIEWER' | 'CANDIDATE';
  text: string;
  kind: string;
}

export type VoicePhase =
  | 'idle' // before the start
  | 'speaking' // the interviewer is talking
  | 'listening' // the microphone is on for the answer
  | 'transcribing' // the answer is being written down
  | 'thinking' // the interviewer is thinking about the reply
  | 'over' // the interview has ended
  | 'error';

export interface VoiceState {
  phase: VoicePhase;
  /** What the interviewer said last: the captions. */
  caption: string | null;
  /** Speech was heard in this answer. */
  heard: boolean;
  /** The answer as written down, while it's on its way. */
  answerText: string | null;
  error: string | null;
  /** What "Try again" does after an error. */
  retry: 'transcribe' | 'send' | 'listen' | null;
}

export interface AnswerToSend {
  text: string;
  code?: string | null;
  codeLanguage?: string | null;
  delivery: AnswerDelivery;
}

export interface VoiceControllerDeps {
  voice: InterviewerVoice;
  recorder: AnswerRecorder;
  /** The answer's audio as text (the interview-prep transcription); `context` is the question. */
  transcribe(audio: Blob, mimeType: string, context: string): Promise<string>;
  /** Sends the answer; the interviewer's reply comes back through `sync`. */
  send(answer: AnswerToSend): Promise<void>;
  /** The camera's measures between two times on the session's clock; null when it's off. */
  camera?: ((fromMs: number, toMs: number) => CameraDelivery | null) | null;
  /** Code written for a coding question, sent with the answer. */
  code?: () => { code: string | null; codeLanguage: string | null };
  /** Whether quiet may end the answer (not while writing code). */
  autoEnd?: () => boolean;
  /** The session's clock, in ms. */
  now: () => number;
  onState: (state: VoiceState) => void;
  silenceMs?: number;
  /** The longest answer before it ends by itself. */
  maxAnswerMs?: number;
  /** Errors' words: the page's own wording for API errors. */
  describeError?: (error: unknown) => string;
}

export const NOTHING_HEARD =
  'Nothing was heard. Check the microphone, speak a little closer, then answer again.';

const INITIAL: VoiceState = {
  phase: 'idle',
  caption: null,
  heard: false,
  answerText: null,
  error: null,
  retry: null,
};

export class VoiceTurnController {
  private state: VoiceState = INITIAL;
  private spokenId: string | null = null;
  private question: VoiceTurn | null = null;
  private detector: SilenceDetector | null = null;
  private listenStart = 0;
  private finishing = false;
  private disposed = false;
  private overTimer: ReturnType<typeof setTimeout> | null = null;
  /** Kept for "Try again". */
  private recording: { audio: Blob; mimeType: string } | null = null;
  private pending: AnswerToSend | null = null;
  private measured: Omit<AnswerDelivery, 'words' | 'wpm' | 'fillers' | 'fillerCount'> | null = null;

  constructor(private readonly deps: VoiceControllerDeps) {}

  get current(): VoiceState {
    return this.state;
  }

  private set(patch: Partial<VoiceState>): void {
    if (this.disposed) return;
    this.state = { ...this.state, ...patch };
    this.deps.onState(this.state);
  }

  private message(error: unknown): string {
    if (this.deps.describeError) return this.deps.describeError(error);
    return error instanceof Error ? error.message : String(error);
  }

  /**
   * The interview as it is now. A new interviewer turn is read aloud and
   * then listened for; an interview that has ended says its last words and
   * stops.
   */
  sync(turns: readonly VoiceTurn[], inProgress: boolean): void {
    if (this.disposed) return;
    const last = turns[turns.length - 1];
    if (!last || last.speaker !== 'INTERVIEWER') {
      if (!inProgress) this.end();
      return;
    }
    if (last.id === this.spokenId) {
      if (!inProgress && this.state.phase !== 'speaking') this.end();
      return;
    }
    if (this.state.phase === 'listening' || this.state.phase === 'transcribing') return;
    this.spokenId = last.id;
    this.question = last;
    void this.speakThenListen(last.text, inProgress);
  }

  private end(): void {
    this.deps.recorder.cancel();
    this.set({ phase: 'over' });
  }

  private async speakThenListen(text: string, listenAfter: boolean): Promise<void> {
    this.set({
      phase: 'speaking',
      caption: text,
      error: null,
      retry: null,
      answerText: null,
      heard: false,
    });
    try {
      await this.deps.voice.speak(spokenText(text));
    } catch {
      // The captions are on screen; go on without the voice.
    }
    if (this.disposed || this.state.phase !== 'speaking' || this.state.caption !== text) return;
    if (!listenAfter) {
      this.end();
      return;
    }
    await this.listen();
  }

  private async listen(): Promise<void> {
    this.detector = new SilenceDetector({ silenceMs: this.deps.silenceMs ?? 2_000 });
    this.listenStart = this.deps.now();
    this.finishing = false;
    this.recording = null;
    this.set({ phase: 'listening', heard: false, error: null, retry: null });
    try {
      await this.deps.recorder.start((level) => this.onLevel(level));
    } catch (error) {
      this.set({ phase: 'error', error: this.message(error), retry: 'listen' });
      return;
    }
    const max = this.deps.maxAnswerMs ?? 5 * 60_000;
    if (this.overTimer) clearTimeout(this.overTimer);
    this.overTimer = setTimeout(() => void this.done(), max);
  }

  private onLevel(level: number): void {
    if (this.state.phase !== 'listening' || !this.detector) return;
    const s = this.detector.feed(level, this.deps.now());
    if (this.detector.heard && !this.state.heard) this.set({ heard: true });
    if (s === 'ended' && (this.deps.autoEnd?.() ?? true)) void this.done();
  }

  /** "Done answering", or the quiet after the answer. */
  async done(): Promise<void> {
    if (this.state.phase !== 'listening' || this.finishing) return;
    this.finishing = true;
    if (this.overTimer) clearTimeout(this.overTimer);
    const detector = this.detector;
    const end = this.deps.now();
    this.set({ phase: 'transcribing' });
    let recorded: { audio: Blob; mimeType: string } | null = null;
    try {
      recorded = await this.deps.recorder.stop();
    } catch {
      recorded = null;
    }
    const code = this.deps.code?.() ?? { code: null, codeLanguage: null };
    if (!recorded || !detector?.heard) {
      if (code.code?.trim()) {
        // Code alone is an answer to a coding question.
        this.measured = this.measure(detector, end);
        await this.sendText('', code);
        return;
      }
      this.set({ phase: 'error', error: NOTHING_HEARD, retry: 'listen' });
      return;
    }
    this.recording = recorded;
    this.measured = this.measure(detector, end);
    await this.transcribeAndSend();
  }

  private measure(
    detector: SilenceDetector | null,
    end: number,
  ): Omit<AnswerDelivery, 'words' | 'wpm' | 'fillers' | 'fillerCount'> {
    const start = this.listenStart;
    const camera = this.deps.camera ? this.deps.camera(start, end) : null;
    return {
      atMs: Math.max(0, Math.round(start)),
      durationMs: Math.max(0, Math.round(end - start)),
      speechMs: Math.round(detector?.speechMs ?? 0),
      pauseBeforeMs:
        detector && detector.firstSpeechAt !== null
          ? Math.max(0, Math.round(detector.firstSpeechAt - start))
          : null,
      longestPauseMs:
        detector && detector.longestGapMs > 0 ? Math.round(detector.longestGapMs) : null,
      camera,
    };
  }

  private async transcribeAndSend(): Promise<void> {
    const recorded = this.recording;
    if (!recorded) return;
    this.set({ phase: 'transcribing', error: null, retry: null });
    let text: string;
    try {
      text = (
        await this.deps.transcribe(recorded.audio, recorded.mimeType, this.question?.text ?? '')
      ).trim();
    } catch (error) {
      this.set({ phase: 'error', error: this.message(error), retry: 'transcribe' });
      return;
    }
    const code = this.deps.code?.() ?? { code: null, codeLanguage: null };
    if (!text && !code.code?.trim()) {
      this.set({ phase: 'error', error: NOTHING_HEARD, retry: 'listen' });
      return;
    }
    await this.sendText(text, code);
  }

  private async sendText(
    text: string,
    code: { code: string | null; codeLanguage: string | null },
  ): Promise<void> {
    const measured = this.measured ?? this.measure(null, this.deps.now());
    const words = countWords(text);
    const fillers = countFillers(text);
    const answer: AnswerToSend = {
      text,
      ...(code.code?.trim() ? { code: code.code, codeLanguage: code.codeLanguage } : {}),
      delivery: {
        ...measured,
        words,
        wpm: wordsPerMinute(words, measured.speechMs),
        fillers: fillers.fillers,
        fillerCount: fillers.total,
      },
    };
    this.pending = answer;
    await this.post();
  }

  private async post(): Promise<void> {
    const answer = this.pending;
    if (!answer) return;
    this.set({ phase: 'thinking', answerText: answer.text, error: null, retry: null });
    try {
      await this.deps.send(answer);
      this.pending = null;
      this.recording = null;
    } catch (error) {
      if (isSavedFailure(error)) {
        // The answer is saved; the page offers the interviewer's retry, and
        // its reply comes back through `sync`.
        this.pending = null;
        this.recording = null;
        return;
      }
      this.set({ phase: 'error', error: this.message(error), retry: 'send' });
    }
  }

  /** "Try again" after an error. */
  async retry(): Promise<void> {
    const kind = this.state.retry;
    if (this.state.phase !== 'error' || !kind) return;
    if (kind === 'transcribe') await this.transcribeAndSend();
    else if (kind === 'send') await this.post();
    else await this.listen();
  }

  /** Types the answer instead (when it couldn't be written down). */
  async sendTyped(text: string): Promise<void> {
    if (this.state.phase !== 'error' || !text.trim()) return;
    if (!this.measured) this.measured = this.measure(this.detector, this.deps.now());
    await this.sendText(text.trim(), this.deps.code?.() ?? { code: null, codeLanguage: null });
  }

  /** "Repeat": the question again; an answer just started is dropped. */
  async repeat(): Promise<void> {
    const text = this.state.caption;
    if (!text || !['listening', 'speaking', 'error'].includes(this.state.phase)) return;
    if (this.overTimer) clearTimeout(this.overTimer);
    this.deps.recorder.cancel();
    this.deps.voice.cancel();
    this.state = { ...this.state, phase: 'idle' };
    await this.speakThenListen(text, true);
  }

  dispose(): void {
    this.disposed = true;
    if (this.overTimer) clearTimeout(this.overTimer);
    this.deps.voice.cancel();
    this.deps.recorder.cancel();
    this.deps.voice.dispose?.();
    this.deps.recorder.dispose?.();
  }
}

/** A failed send where the server kept the answer (503: no AI could reply). */
function isSavedFailure(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    (error as { status: unknown }).status === 503
  );
}

/** The interviewer's words as they should be spoken: markdown and code left out. */
export function spokenText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/(\*\*|__|\*|_)(\S[\s\S]*?\S|\S)\1/g, '$2')
    .replace(/\s+/g, ' ')
    .trim();
}
