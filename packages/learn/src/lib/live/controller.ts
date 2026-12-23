import { ApiError } from '../api';
import { liveErrorMessage, type LiveApi, type LivePracticeView } from '../live-practice';

import { MicDeniedError, type LiveMic } from './mic';
import { PcmRingBuffer } from './pcm-ring-buffer';
import {
  answerContext,
  answerRequestEvent,
  appendAudioEvent,
  cancelResponseEvent,
  LIVE_QUESTION_NOT_CAPTURED,
  LIVE_TRANSCRIPT_WAIT_MS,
  LiveConversation,
  type AnswerInput,
  type LiveCard,
  type LiveRole,
  type LiveTurn,
  type LiveTurnReason,
  type RealtimeConnector,
  type RealtimeSocket,
} from './realtime';
import type { LiveVoice } from './speaker-embedder';
import {
  checkTake,
  isFillerTranscript,
  pcmLevel,
  REALTIME_CHUNK_BYTES,
  REALTIME_SAMPLE_RATE,
  speakerSamples,
  trimSilence,
} from './voice-math';

/** What the page says when the microphone permission is refused. */
export const LIVE_MIC_DENIED_MESSAGE =
  "Offerpath can't use the microphone. Allow it for this app (Windows: Settings → Privacy & security → Microphone), or type a question below.";

/** What the page says when the app can't tell the user's voice apart. */
export const LIVE_VOICE_HINT = 'Set up your voice so only the interviewer gets answers';

/**
 * A turn shorter than this (ms) is too short to tell whose voice it is: the
 * interviewer's, unless its transcript is only filler ("yes", "okay").
 */
export const LIVE_MIN_CHECKED_TURN_MS = 1000;

/** How long (ms) a short turn waits for its transcript, to tell filler from a question. */
export const LIVE_FILLER_WAIT_MS = 2500;

/** A turn judged the interviewer's with confidence teaches the partner's voice when it's at least this long (ms). */
export const LIVE_LEARN_PARTNER_MS = 2000;

/** What the interviewer reads so the app learns their voice (about 6 s). */
export const PARTNER_SENTENCE =
  "Thanks for coming in today. Let's start with a short introduction, and then tell me about a project you're proud of.";

/** The interviewer's reading stops by itself after this (ms). */
export const PARTNER_MAX_MS = 8000;

/** Where reading the interviewer's voice is. */
export type PartnerStep = 'offer' | 'recording' | 'processing' | 'done' | 'skipped';

/** The connection to OpenAI Realtime. */
export type LiveConnection = 'offline' | 'connecting' | 'connected' | 'reconnecting';

/** Loads what a session needs to recognise the user's voice; null when it can't. */
export type LiveVoiceLoader = () => Promise<LiveVoice | null>;

/** The calls a session makes. */
export type LiveSessionApi = Pick<
  LiveApi,
  'get' | 'realtime' | 'saveExchange' | 'updateExchange' | 'removeExchange' | 'end' | 'remove'
>;

/** One spoken turn's voice check, by OpenAI's item id. */
interface TurnCheck {
  startMs: number | null;
  endMs: number | null;
  committed: boolean;
  /** Decided (a role, or filler). */
  decided: boolean;
  role: LiveRole | null;
  asked: boolean;
  /** The windows' average embedding, for corrections. */
  embedding: Float32Array | null;
  /** The connection it was heard on: its audio item only exists there. */
  connectionNo: number;
}

/** The answer asked for and not done yet. */
interface AnswerRequest {
  id: string;
  turns: LiveTurn[];
  /** It referred to audio items (not text). */
  references: boolean;
}

export interface LiveControllerOptions {
  api: LiveSessionApi;
  sessionId: string;
  initial?: LivePracticeView | null;
  mic: LiveMic;
  connect: RealtimeConnector;
  loadVoice?: LiveVoiceLoader;
  /** Waits (ms) between reconnect attempts (the first one is immediate). */
  reconnectDelays?: number[];
  /** Waits (ms) between attempts to save an exchange. */
  saveRetryDelays?: number[];
  transcriptWait?: number;
  /** How long a short turn waits for its transcript (ms). */
  fillerWait?: number;
}

const intOf = (v: unknown): number | null => (typeof v === 'number' ? Math.trunc(v) : null);

/**
 * One live-practice session on screen; the phone's `LivePracticeController`.
 * Listening gets a realtime pass from the API, connects to OpenAI and
 * streams the microphone ~100 ms at a time, keeping the last minute of it.
 * When OpenAI's voice detection ends a turn, the turn's audio is compared
 * with the user's voiceprint: the user's own turns (the interviewee's) are
 * only captioned, and an answer is asked for each of the interviewer's.
 * Each finished card is saved as an exchange. A dropped connection is
 * reconnected with a new pass while listening. Also: typed questions,
 * ending and deleting.
 *
 * React reads it through `subscribe` / `version` (useSyncExternalStore).
 */
export class LivePracticeController {
  readonly sessionId: string;
  readonly conversation: LiveConversation;
  view: LivePracticeView | null;
  /** Why the first load failed (nothing to show yet). */
  loadError: unknown = null;
  connection: LiveConnection = 'offline';
  /** The mic is on. */
  listening = false;
  /** Asking for the permission / connecting / starting the recorder. */
  startingMic = false;
  /** Why listening couldn't start (permission refused, ...). */
  micError: string | null = null;
  /** OpenAI's (or the server's) last error, word for word, until dismissed. */
  banner: string | null = null;
  ending = false;
  /** The user's voiceprint and model; null when it isn't set up (every turn is answered). */
  voice: LiveVoice | null = null;
  /** The voice has been looked for. */
  voiceChecked = false;
  /** Typed questions being sent. */
  asking = 0;
  /** The input level, 0 to 1, for a meter. */
  level = 0;
  /** Bumped on every change. */
  version = 0;
  /** The last failed action's sentence (end, delete, a too-long question), for a toast. */
  lastActionError: string | null = null;
  /** Counts failed actions, so the same sentence twice still shows twice. */
  actionErrors = 0;
  /** Reading the interviewer's voice at the start (optional). */
  partnerStep: PartnerStep = 'offer';
  /** Why the interviewer's reading can't be used. */
  partnerError: string | null = null;
  /** How long the interviewer's reading is so far (ms). */
  partnerElapsedMs = 0;

  private readonly api: LiveSessionApi;
  private readonly mic: LiveMic;
  private readonly connector: RealtimeConnector;
  private readonly loadVoiceFn: LiveVoiceLoader | undefined;
  private readonly reconnectDelays: number[];
  private readonly saveRetryDelays: number[];
  private readonly listeners = new Set<() => void>();
  private voiceLoading: Promise<void> | null = null;
  private socket: RealtimeSocket | null = null;
  private connecting: Promise<boolean> | null = null;
  private reconnecting = false;
  private reconnectDone: Promise<void> | null = null;
  private pending: Uint8Array[] = [];
  private pendingBytes = 0;
  /** What was sent on this connection, by milliseconds since its first byte. */
  private readonly sentAudio = new PcmRingBuffer();
  /** Counts connections, so a voice check that finishes after a reconnect is dropped. */
  private connectionNo = 0;
  private readonly checks = new Map<string, TurnCheck>();
  /** Turns waiting for an answer to be asked for (one answer at a time). */
  private readonly toAnswer: LiveTurn[] = [];
  /** An answer was asked for and isn't done yet. */
  private answerActive = false;
  /** ... and hasn't started either. */
  private answerRequested = false;
  private request: AnswerRequest | null = null;
  private requests = 0;
  /** OpenAI refused a request that referred to audio items: ask with the transcripts' text instead. */
  private textOnly = false;
  /** The interviewer's reading, as it's recorded. */
  private partnerAudio: Uint8Array[] = [];
  private partnerBytes = 0;
  private partnerTimer: ReturnType<typeof setTimeout> | null = null;
  /** The mic was started only for the interviewer's reading. */
  private partnerMicOnly = false;
  private readonly saves = new Set<Promise<void>>();
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private disposed = false;
  private loading = false;
  private readonly fillerWait: number;

  constructor(options: LiveControllerOptions) {
    this.api = options.api;
    this.sessionId = options.sessionId;
    this.view = options.initial ?? null;
    this.mic = options.mic;
    this.connector = options.connect;
    this.loadVoiceFn = options.loadVoice;
    this.reconnectDelays = options.reconnectDelays ?? [1000, 2000, 4000];
    this.saveRetryDelays = options.saveRetryDelays ?? [1000, 3000];
    this.conversation = new LiveConversation({
      onChanged: () => this.notify(),
      onFinished: (card) => void this.save(card),
      onQuestionChanged: (card) => void this.updateQuestion(card),
      onError: (message, code) => this.onRealtimeError(message, code),
      checksSpeakers: true,
      transcriptWait: options.transcriptWait ?? LIVE_TRANSCRIPT_WAIT_MS,
    });
    this.fillerWait = options.fillerWait ?? LIVE_FILLER_WAIT_MS;
  }

  // -- For React ----------------------------------------------------------------

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getVersion = (): number => this.version;

  private notify(): void {
    if (this.disposed) return;
    this.version++;
    for (const l of [...this.listeners]) l();
  }

  get isEnded(): boolean {
    return this.view?.status === 'ENDED';
  }

  /** Show "set up your voice": it's been looked for and isn't there. */
  get showVoiceHint(): boolean {
    return this.voiceChecked && this.voice === null;
  }

  /** Cards to show while the session runs, newest first. */
  get cards(): LiveCard[] {
    return this.conversation.visibleCards.reverse();
  }

  /** Saved exchanges that aren't on screen as a card already, newest first. */
  get earlierExchanges() {
    const shown = new Set(this.conversation.cards.map((c) => c.exchangeId).filter(Boolean));
    return (this.view?.exchanges ?? []).filter((e) => !shown.has(e.id)).reverse();
  }

  private fail(error: unknown): void {
    this.actionFailed(liveErrorMessage(error));
  }

  private actionFailed(message: string): void {
    this.lastActionError = message;
    this.actionErrors++;
    this.notify();
  }

  dismissBanner(): void {
    if (this.banner === null) return;
    this.banner = null;
    this.notify();
  }

  private apply(next: LivePracticeView): void {
    if (this.disposed) return;
    this.view = next;
    this.loadError = null;
    this.notify();
  }

  async load(): Promise<void> {
    if (this.loading || this.disposed) return;
    this.loading = true;
    try {
      this.apply(await this.api.get(this.sessionId));
    } catch (error) {
      if (!this.view) this.loadError = error;
      this.notify();
    } finally {
      this.loading = false;
    }
  }

  // -- Your voice -------------------------------------------------------------

  /** Looks for the user's voiceprint (once; `reloadVoice` looks again). */
  loadVoice(): Promise<void> {
    return (this.voiceLoading ??= this.loadVoiceNow());
  }

  private async loadVoiceNow(): Promise<void> {
    let found: LiveVoice | null = null;
    try {
      found = (await this.loadVoiceFn?.()) ?? null;
    } catch {
      found = null;
    }
    if (this.disposed) {
      void found?.dispose().catch(() => undefined);
      return;
    }
    const old = this.voice;
    this.voice = found;
    this.voiceChecked = true;
    if (old && old !== found) void old.dispose().catch(() => undefined);
    this.notify();
  }

  /** Looks for the voiceprint again (after the voice setup). */
  reloadVoice(): Promise<void> {
    this.voiceLoading = null;
    return this.loadVoice();
  }

  /** Who spoke each turn, from OpenAI's voice detection events. */
  private route(e: Record<string, unknown>): void {
    const itemId = typeof e.item_id === 'string' ? e.item_id : null;
    switch (e.type) {
      case 'input_audio_buffer.speech_started':
        if (itemId) this.checkFor(itemId).startMs = intOf(e.audio_start_ms);
        break;
      case 'input_audio_buffer.speech_stopped':
        if (itemId) {
          const check = this.checkFor(itemId);
          check.endMs = intOf(e.audio_end_ms);
          this.classify(itemId, check);
        }
        break;
      case 'input_audio_buffer.committed':
        if (itemId) {
          const check = this.checkFor(itemId);
          check.committed = true;
          if (!check.decided && check.endMs === null) {
            // No end of speech was seen: nothing to check.
            this.decide(itemId, check, 'interviewer', 'short');
          } else {
            this.askIfReady(itemId, check);
          }
        }
        break;
      case 'response.created': {
        this.answerRequested = false;
        // Its turns were corrected to the user's before it started: stop it.
        const r = e.response as { id?: unknown } | undefined;
        const card = this.conversation.cards.find((c) => c.responseId === r?.id);
        if (card?.hidden && card.responseId) this.send(cancelResponseEvent(card.responseId));
        break;
      }
      case 'response.done':
        this.answerActive = false;
        this.answerRequested = false;
        this.request = null;
        this.askNext();
        break;
      case 'error': {
        const err = typeof e.error === 'object' && e.error !== null ? e.error : {};
        const code = (err as { code?: unknown }).code;
        const request = this.request;
        if (code === 'conversation_already_has_active_response') {
          // Ours was refused: ask again when that one is done.
          if (request) this.toAnswer.unshift(...this.conversation.withdrawExpected(request.id));
          this.request = null;
          this.answerActive = true;
          this.answerRequested = false;
        } else if (this.answerRequested && request) {
          // The request itself failed; don't wait for it.
          const turns = this.conversation.withdrawExpected(request.id);
          this.answerActive = false;
          this.answerRequested = false;
          this.request = null;
          if (request.references && !this.textOnly) {
            // OpenAI didn't take the reference to the audio: ask again with the words.
            this.textOnly = true;
            this.banner = null;
            this.toAnswer.unshift(...turns);
          }
          this.askNext();
        }
        break;
      }
    }
  }

  private checkFor(itemId: string): TurnCheck {
    const known = this.checks.get(itemId);
    if (known) return known;
    if (this.checks.size > 200) {
      const first = this.checks.keys().next().value;
      if (first !== undefined) this.checks.delete(first);
    }
    const check: TurnCheck = {
      startMs: null,
      endMs: null,
      committed: false,
      decided: false,
      role: null,
      asked: false,
      embedding: null,
      connectionNo: this.connectionNo,
    };
    this.checks.set(itemId, check);
    return check;
  }

  /**
   * Compares the turn's audio with the voices. Too short to check: filler
   * isn't answered, anything else is the interviewer's. Not in the buffer,
   * or no voiceprint: the interviewer's.
   */
  private classify(itemId: string, check: TurnCheck): void {
    if (check.decided) return;
    const voice = this.voice;
    const { startMs: start, endMs: end } = check;
    if (start !== null && end !== null && end - start < LIVE_MIN_CHECKED_TURN_MS) {
      this.checkShort(itemId, check);
      return;
    }
    if (!voice || start === null || end === null) {
      this.decide(itemId, check, 'interviewer', voice ? 'short' : 'noVoice');
      return;
    }
    const pcm = this.sentAudio.slice(start, end);
    if (!pcm) {
      this.decide(itemId, check, 'interviewer', 'short');
      return;
    }
    const connectionNo = this.connectionNo;
    void (async () => {
      let role: LiveRole = 'interviewer';
      let scores: { score?: number | null; partnerScore?: number | null } = {};
      try {
        // Window by window, so a turn where both spoke is the interviewer's.
        const verdict = await voice.judge(speakerSamples(pcm, REALTIME_SAMPLE_RATE));
        role = verdict.role;
        scores = { score: verdict.score, partnerScore: verdict.partnerScore };
        check.embedding = verdict.embedding;
        // Clearly the other voice: it teaches the partner's voice (when they didn't read).
        if (verdict.confident && verdict.embedding && end - start >= LIVE_LEARN_PARTNER_MS) {
          voice.learnPartner(verdict.embedding);
        }
      } catch {
        // Can't tell: answer it.
      }
      if (this.disposed || connectionNo !== this.connectionNo) return;
      this.decide(itemId, check, role, 'voice', scores);
    })();
  }

  /** A short turn: filler ("yes", "okay", "hmm") isn't answered; anything else is the interviewer's. */
  private checkShort(itemId: string, check: TurnCheck): void {
    const turn = this.conversation.turn(itemId);
    if (!turn) return;
    const connectionNo = this.connectionNo;
    void this.conversation.whenTranscribed([turn], this.fillerWait).then(() => {
      if (this.disposed || connectionNo !== this.connectionNo || check.decided) return;
      if (turn.done && isFillerTranscript(turn.text)) {
        this.decide(itemId, check, null, 'filler');
      } else {
        this.decide(itemId, check, 'interviewer', 'short');
      }
    });
  }

  private decide(
    itemId: string,
    check: TurnCheck,
    role: LiveRole | null,
    reason: LiveTurnReason,
    scores: { score?: number | null; partnerScore?: number | null } = {},
  ): void {
    if (check.decided) return;
    check.decided = true;
    check.role = role;
    this.conversation.setRole(itemId, role, reason, scores);
    this.askIfReady(itemId, check);
  }

  /** The interviewer's turn is in the conversation: ask for its answer. */
  private askIfReady(itemId: string, check: TurnCheck): void {
    if (check.asked || !check.committed || check.role !== 'interviewer') return;
    check.asked = true;
    const turn = this.conversation.turn(itemId);
    if (turn) this.requestAnswer(turn);
  }

  /** Asks for an answer to `turn`, or queues it while one is being written. */
  private requestAnswer(turn: LiveTurn): void {
    if (!this.toAnswer.includes(turn)) this.toAnswer.push(turn);
    this.askNext();
  }

  /**
   * Asks for one answer to the queued turns (together: a question said in
   * two parts gets one answer), with the last answers as context.
   */
  private askNext(): void {
    if (this.answerActive || this.toAnswer.length === 0 || !this.socket) return;
    const turns = this.toAnswer.splice(0).filter((t) => t.role === 'interviewer');
    if (turns.length === 0) return;
    this.answerActive = true;
    this.answerRequested = true;
    if (this.textOnly && turns.some((t) => !t.done)) {
      // Asking with the words: wait for them first.
      const connectionNo = this.connectionNo;
      void this.conversation.whenTranscribed(turns, LIVE_TRANSCRIPT_WAIT_MS).then(() => {
        if (this.disposed || connectionNo !== this.connectionNo) return;
        this.sendRequest(turns);
      });
      return;
    }
    this.sendRequest(turns);
  }

  private sendRequest(turns: LiveTurn[]): void {
    const inputs: AnswerInput[] = [];
    let references = false;
    for (const t of turns) {
      const check = t.itemId ? this.checks.get(t.itemId) : undefined;
      if (t.itemId && check && check.connectionNo === this.connectionNo && !this.textOnly) {
        inputs.push({ itemId: t.itemId });
        references = true;
      } else if (t.text.trim().length > 0) {
        // Typed, from an older connection, or OpenAI refused references.
        inputs.push({ text: t.text.trim() });
      }
    }
    if (inputs.length === 0 || !this.socket) {
      this.answerActive = false;
      this.answerRequested = false;
      this.askNext();
      return;
    }
    const id = `a${++this.requests}`;
    this.request = { id, turns, references };
    this.conversation.expectAnswer(id, turns);
    const context = answerContext(this.conversation.answered);
    this.send(answerRequestEvent(id, inputs, context));
  }

  /** A new connection: new milliseconds, nothing pending. Checks stay (corrections need them). */
  private resetTurns(): void {
    this.connectionNo++;
    this.sentAudio.reset();
    this.toAnswer.length = 0;
    this.answerActive = false;
    this.answerRequested = false;
    this.request = null;
  }

  private onMessage(raw: string): void {
    let decoded: unknown;
    try {
      decoded = JSON.parse(raw);
    } catch {
      return;
    }
    if (typeof decoded !== 'object' || decoded === null || Array.isArray(decoded)) return;
    const event = decoded as Record<string, unknown>;
    this.conversation.handleEvent(event);
    if (!this.disposed) this.route(event);
  }

  // -- Connection -------------------------------------------------------------

  /** A pass from the API, then the socket. Throws when either fails. */
  private async open(): Promise<void> {
    const pass = await this.api.realtime(this.sessionId);
    if (this.disposed) return;
    const socketRef: { current: RealtimeSocket | null } = { current: null };
    const handlers = {
      onMessage: (data: string) => {
        if (socketRef.current !== null && this.socket === socketRef.current) this.onMessage(data);
      },
      onClose: () => this.onClosed(socketRef.current),
    };
    const socket = await this.connector(pass.url, pass.clientSecret, handlers);
    socketRef.current = socket;
    if (this.disposed) {
      socket.close();
      return;
    }
    this.resetTurns();
    this.socket = socket;
    this.connection = 'connected';
    this.notify();
  }

  private async ensureConnected(): Promise<boolean> {
    // A reconnect is running: wait for it rather than open a second socket.
    if (this.reconnectDone) await this.reconnectDone;
    if (this.socket) return true;
    this.connecting ??= this.connectFirst().finally(() => {
      this.connecting = null;
    });
    return this.connecting;
  }

  private async connectFirst(): Promise<boolean> {
    this.connection = 'connecting';
    this.notify();
    try {
      await this.open();
      return this.socket !== null;
    } catch (error) {
      this.connectFailed(error);
      return false;
    }
  }

  private connectFailed(error: unknown): void {
    this.connection = 'offline';
    this.banner =
      error instanceof ApiError
        ? liveErrorMessage(error)
        : `Couldn't connect to OpenAI: ${error instanceof Error ? error.message : String(error)}`;
    // The session ended elsewhere: show it as ended.
    if (error instanceof ApiError && error.status === 409) void this.load();
    this.notify();
  }

  /** Retrying won't help: no key, ended, not found, ... */
  private static fatal(error: unknown): boolean {
    return error instanceof ApiError && error.status >= 400 && error.status < 500;
  }

  /** The socket closed. Expected when this side closed it; otherwise reconnect while listening. */
  private onClosed(socket: RealtimeSocket | null): void {
    if (socket === null || socket !== this.socket || this.disposed) return;
    this.socket = null;
    if (this.listening) {
      void this.reconnect();
    } else {
      this.conversation.interrupt();
      this.connection = 'offline';
      this.notify();
    }
  }

  private closeSocket(): void {
    const socket = this.socket;
    this.socket = null;
    this.resetTurns();
    socket?.close();
    this.connection = 'offline';
  }

  /** A new pass and a new socket, a few times with a growing wait. The cards stay. */
  private async reconnect(): Promise<void> {
    if (this.reconnecting || this.disposed) return;
    this.reconnecting = true;
    let finish: () => void = () => undefined;
    this.reconnectDone = new Promise<void>((resolve) => (finish = resolve));
    this.closeSocket();
    this.conversation.interrupt();
    this.connection = 'reconnecting';
    this.notify();
    let failure: unknown = null;
    for (let attempt = 0; attempt <= this.reconnectDelays.length; attempt++) {
      if (attempt > 0) await this.sleep(this.reconnectDelays[attempt - 1] ?? 1000);
      if (this.disposed || !this.listening || this.isEnded) {
        failure = null;
        break;
      }
      try {
        await this.open();
        failure = null;
        break;
      } catch (error) {
        failure = error;
        if (LivePracticeController.fatal(error)) break;
      }
    }
    this.reconnecting = false;
    this.reconnectDone = null;
    finish();
    if (this.disposed) return;
    if (!this.socket) this.connection = 'offline';
    if (failure !== null) {
      this.connectFailed(failure);
      await this.pauseListening();
    }
    this.notify();
  }

  private send(event: Record<string, unknown>): void {
    this.socket?.send(JSON.stringify(event));
  }

  private onRealtimeError(message: string, code: string | null): void {
    // An answer was asked for while one was being written: it's asked again.
    if (code === 'conversation_already_has_active_response') return;
    const expired =
      code === 'session_expired' || message.toLowerCase().includes('maximum duration');
    if (expired) {
      if (this.listening) {
        void this.reconnect();
      } else {
        this.closeSocket();
        this.conversation.interrupt();
      }
      return;
    }
    this.banner = message;
  }

  // -- Microphone -------------------------------------------------------------

  /** Turns the mic on: a connection, the permission, then the audio. Returns whether it's listening. */
  async startListening(): Promise<boolean> {
    if (this.listening || this.startingMic || this.isEnded || this.disposed) return this.listening;
    this.startingMic = true;
    this.micError = null;
    this.notify();
    try {
      if (!(await this.ensureConnected()) || this.disposed) return false;
      // Turns are checked against the voiceprint from the first one.
      await this.loadVoice();
      if (this.disposed) return false;
      if (this.partnerMicOnly) {
        // The mic is already on for the interviewer's reading: it stays on.
        this.partnerMicOnly = false;
      } else {
        await this.mic.start((chunk) => this.onAudio(chunk));
      }
      if (this.disposed) {
        void this.mic.stop();
        return false;
      }
      this.listening = true;
      return true;
    } catch (error) {
      this.micError =
        error instanceof MicDeniedError
          ? LIVE_MIC_DENIED_MESSAGE
          : `Couldn't start the microphone: ${error instanceof Error ? error.message : String(error)}`;
      return false;
    } finally {
      this.startingMic = false;
      this.notify();
    }
  }

  private onAudio(chunk: Uint8Array): void {
    if (this.partnerStep === 'recording') {
      // The interviewer's reading: kept here, never sent to OpenAI.
      this.partnerAudio.push(chunk);
      this.partnerBytes += chunk.byteLength;
      this.partnerElapsedMs = Math.floor(this.partnerBytes / ((REALTIME_SAMPLE_RATE * 2) / 1000));
      this.level = pcmLevel(chunk);
      this.notify();
      return;
    }
    if (!this.listening && !this.startingMic) return;
    this.pending.push(chunk);
    this.pendingBytes += chunk.byteLength;
    if (this.pendingBytes >= REALTIME_CHUNK_BYTES) this.flushAudio();
  }

  /** Sends what's been recorded (whole samples only; an odd byte waits). */
  private flushAudio(): void {
    if (this.pendingBytes === 0) return;
    const all = new Uint8Array(this.pendingBytes);
    let offset = 0;
    for (const p of this.pending) {
      all.set(p, offset);
      offset += p.byteLength;
    }
    const even = all.byteLength - (all.byteLength % 2);
    this.pending = even < all.byteLength ? [all.slice(even)] : [];
    this.pendingBytes = all.byteLength - even;
    const bytes = all.subarray(0, even);
    if (bytes.byteLength === 0) return;
    this.level = pcmLevel(bytes);
    this.notify();
    // Not connected (reconnecting): the audio is dropped.
    if (this.socket) this.sendAudio(bytes);
  }

  /** Sends audio and keeps it, so a turn can be cut out of it. */
  private sendAudio(bytes: Uint8Array): void {
    this.sentAudio.add(bytes);
    this.send(appendAudioEvent(bytes));
  }

  /** Turns the mic off. Speech cut off midway is still answered: a second of silence lets OpenAI see its end. */
  async pauseListening(): Promise<void> {
    if (!this.listening) return;
    if (this.partnerStep === 'recording') void this.stopPartner();
    this.listening = false;
    this.notify();
    try {
      await this.mic.stop();
    } catch {
      // Stopping is best effort.
    }
    this.flushAudio();
    this.pending = [];
    this.pendingBytes = 0;
    if (this.conversation.speech === 'hearing' && this.socket) {
      this.sendAudio(new Uint8Array(REALTIME_SAMPLE_RATE * 2));
    }
    if (!this.disposed) {
      this.level = 0;
      this.notify();
    }
  }

  toggleListening(): Promise<unknown> {
    return this.listening ? this.pauseListening() : this.startListening();
  }

  // -- Questions and answers --------------------------------------------------

  /** A typed question, answered like the interviewer's spoken ones. Returns whether it was sent. */
  async ask(text: string): Promise<boolean> {
    const t = text.trim();
    if (t.length === 0 || this.isEnded || this.disposed) return false;
    if (t.length > 2000) {
      this.actionFailed('Keep it under 2,000 characters.');
      return false;
    }
    this.asking++;
    this.notify();
    try {
      if (!(await this.ensureConnected()) || this.disposed) return false;
      // Sent as the answer's input text; never added to the conversation.
      this.requestAnswer(this.conversation.addTyped(t));
      return true;
    } finally {
      this.asking--;
      this.notify();
    }
  }

  private save(card: LiveCard): Promise<void> {
    // An answer to the user's own words ("That was me") isn't kept.
    if (card.hidden) return Promise.resolve();
    const future = this.saveNow(card);
    this.saves.add(future);
    return future.finally(() => this.saves.delete(future));
  }

  private async saveNow(card: LiveCard): Promise<void> {
    if (card.save === 'saving' || card.save === 'saved') return;
    card.save = 'saving';
    card.saveError = null;
    this.notify();
    const question = card.question.length === 0 ? LIVE_QUESTION_NOT_CAPTURED : card.question;
    for (let attempt = 0; ; attempt++) {
      try {
        const exchange = await this.api.saveExchange(this.sessionId, question, card.answer);
        card.exchangeId = exchange.id;
        card.savedQuestion = question;
        card.save = 'saved';
        break;
      } catch (error) {
        const ended = error instanceof ApiError && error.status === 409;
        if (ended || this.disposed || attempt >= this.saveRetryDelays.length) {
          card.save = 'failed';
          card.saveError = liveErrorMessage(error);
          break;
        }
        await this.sleep(this.saveRetryDelays[attempt] ?? 1000);
      }
    }
    this.notify();
    if (card.save !== 'saved') return;
    // Corrected or caught up while it was being saved.
    if (card.hidden) await this.forget(card);
    else await this.updateQuestion(card);
  }

  /** The question's transcript came after the exchange was saved: the saved question is put right. */
  private async updateQuestion(card: LiveCard): Promise<void> {
    const question = card.question;
    if (
      card.save !== 'saved' ||
      !card.exchangeId ||
      card.hidden ||
      question.length === 0 ||
      question === card.savedQuestion
    ) {
      return;
    }
    const before = card.savedQuestion;
    card.savedQuestion = question;
    try {
      await this.api.updateExchange(this.sessionId, card.exchangeId, question);
    } catch {
      // Best effort: the answer itself is saved.
      if (card.savedQuestion === question) card.savedQuestion = before;
    }
  }

  /** Removes a saved answer to the user's own words. */
  private async forget(card: LiveCard): Promise<void> {
    const id = card.exchangeId;
    if (!id) return;
    card.exchangeId = null;
    card.save = 'none';
    try {
      await this.api.removeExchange(this.sessionId, id);
    } catch {
      // Best effort: it stays in the saved session.
    }
    this.notify();
  }

  // -- Corrections ----------------------------------------------------------------

  /**
   * "That was the interviewer → answer it": the turn gets an answer (by its
   * audio on this connection, else by its words), and its voice counts as
   * the partner's for the rest of the session.
   */
  markInterviewer(turn: LiveTurn): void {
    if (this.isEnded || this.disposed) return;
    const check = turn.itemId ? this.checks.get(turn.itemId) : undefined;
    if (check?.embedding) this.voice?.addPartnerExample(check.embedding);
    if (check) {
      check.decided = true;
      check.role = 'interviewer';
    }
    this.conversation.setRole(turn.itemId, 'interviewer', 'corrected');
    if (turn.itemId === null) turn.role = 'interviewer';
    const answered = this.conversation.cardsFor(turn).some((c) => !c.hidden && c.hasAnswer);
    if (answered || this.toAnswer.includes(turn) || this.request?.turns.includes(turn)) {
      this.notify();
      return;
    }
    if (check && !check.committed) {
      // Asked for once it's committed.
      this.notify();
      return;
    }
    if (check) check.asked = true;
    this.requestAnswer(turn);
    this.notify();
  }

  /**
   * "That was me": the turn isn't answered. An answer being written stops,
   * one on screen goes (and its saved exchange), and its voice counts as the
   * user's for the rest of the session.
   */
  markMine(turn: LiveTurn): void {
    if (this.disposed) return;
    const check = turn.itemId ? this.checks.get(turn.itemId) : undefined;
    if (check?.embedding) this.voice?.addUserExample(check.embedding);
    if (check) {
      check.decided = true;
      check.role = 'interviewee';
    }
    this.conversation.setRole(turn.itemId, 'interviewee', 'corrected');
    if (turn.itemId === null) turn.role = 'interviewee';
    const queued = this.toAnswer.indexOf(turn);
    if (queued >= 0) this.toAnswer.splice(queued, 1);
    for (const card of this.conversation.cardsFor(turn)) {
      if (!card.hidden) continue;
      if (!card.answerDone && card.responseId) this.send(cancelResponseEvent(card.responseId));
      if (card.save === 'saved') void this.forget(card);
    }
    this.notify();
  }

  // -- The interviewer's voice ------------------------------------------------------

  /** Whether to offer reading the interviewer's voice: the user's voice is set up and it isn't done or skipped. */
  get offersPartner(): boolean {
    return this.voice !== null && !this.isEnded && this.partnerStep !== 'skipped';
  }

  /**
   * Records the interviewer reading `PARTNER_SENTENCE` (it stops by itself
   * after `PARTNER_MAX_MS`). Nothing recorded meanwhile goes to OpenAI.
   */
  async recordPartner(): Promise<void> {
    if (!this.voice || this.partnerStep === 'recording' || this.partnerStep === 'processing') {
      return;
    }
    this.partnerError = null;
    this.partnerAudio = [];
    this.partnerBytes = 0;
    this.partnerElapsedMs = 0;
    this.partnerStep = 'recording';
    this.notify();
    if (!this.listening) {
      try {
        this.partnerMicOnly = true;
        await this.mic.start((chunk) => this.onAudio(chunk));
      } catch (error) {
        this.partnerMicOnly = false;
        this.partnerStep = 'offer';
        this.partnerError =
          error instanceof MicDeniedError
            ? LIVE_MIC_DENIED_MESSAGE
            : `Couldn't start the microphone: ${error instanceof Error ? error.message : String(error)}`;
        this.notify();
        return;
      }
    }
    if (this.disposed) return;
    this.partnerTimer = setTimeout(() => void this.stopPartner(), PARTNER_MAX_MS);
  }

  /** Stops the interviewer's reading and learns their voice from it. */
  async stopPartner(): Promise<void> {
    if (this.partnerStep !== 'recording') return;
    if (this.partnerTimer !== null) clearTimeout(this.partnerTimer);
    this.partnerTimer = null;
    this.partnerStep = 'processing';
    this.notify();
    if (this.partnerMicOnly) {
      this.partnerMicOnly = false;
      try {
        await this.mic.stop();
      } catch {
        // Stopping is best effort.
      }
      this.level = 0;
    }
    const pcm = new Uint8Array(this.partnerBytes);
    let offset = 0;
    for (const part of this.partnerAudio) {
      pcm.set(part, offset);
      offset += part.byteLength;
    }
    this.partnerAudio = [];
    this.partnerBytes = 0;
    const voice = this.voice;
    const speech = trimSilence(speakerSamples(pcm, REALTIME_SAMPLE_RATE));
    const problem = checkTake(speech, { minSeconds: 3 });
    if (!voice || problem) {
      this.partnerStep = 'offer';
      this.partnerError =
        problem === 'tooQuiet'
          ? 'That was too quiet. The interviewer should speak at their normal distance, a little louder.'
          : 'That was too short. Ask the interviewer to read the whole sentence.';
      this.notify();
      return;
    }
    try {
      const examples = await voice.examplesOf(speech);
      if (this.disposed) return;
      voice.setPartner(examples);
      this.partnerStep = 'done';
    } catch (error) {
      this.partnerStep = 'offer';
      this.partnerError = `Couldn't recognise that recording: ${error instanceof Error ? error.message : String(error)}`;
    }
    this.notify();
  }

  /** Goes on without the interviewer's voice (it's learned from their turns instead). */
  skipPartner(): void {
    if (this.partnerStep === 'recording' || this.partnerStep === 'processing') return;
    this.partnerStep = 'skipped';
    this.partnerError = null;
    this.notify();
  }

  /** Reads the interviewer's voice again. */
  recordPartnerAgain(): void {
    if (this.partnerStep !== 'done') return;
    this.partnerStep = 'offer';
    this.notify();
  }

  /** Tries a failed save again. */
  retrySave(card: LiveCard): Promise<void> {
    if (card.save !== 'failed') return Promise.resolve();
    return this.save(card);
  }

  /** Stops listening, saves the answers on screen, closes the connection and ends the session. */
  async end(): Promise<boolean> {
    if (this.ending || this.isEnded) return false;
    this.ending = true;
    this.notify();
    try {
      await this.pauseListening();
      this.conversation.finishAll();
      this.closeSocket();
      if (this.saves.size > 0) {
        await Promise.race([
          Promise.allSettled([...this.saves]),
          new Promise((resolve) => setTimeout(resolve, 15_000)),
        ]);
      }
      this.apply(await this.api.end(this.sessionId));
      return true;
    } catch (error) {
      this.fail(error);
      return false;
    } finally {
      this.ending = false;
      this.notify();
    }
  }

  async delete(): Promise<boolean> {
    try {
      await this.pauseListening();
      this.closeSocket();
      await this.api.remove(this.sessionId);
      return true;
    } catch (error) {
      this.fail(error);
      return false;
    }
  }

  /** A wait that `dispose` cancels. */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.timers.delete(timer);
        resolve();
      }, ms);
      this.timers.add(timer);
    });
  }

  dispose(): void {
    this.disposed = true;
    if (this.partnerTimer !== null) clearTimeout(this.partnerTimer);
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    this.listening = false;
    void this.mic.dispose().catch(() => undefined);
    this.closeSocket();
    void this.voice?.dispose().catch(() => undefined);
    this.voice = null;
    this.conversation.dispose();
    this.listeners.clear();
  }
}
