import type { RealtimeConnector } from '../live/realtime';
import { pcmLevel } from '../live/voice-math';
import {
  callErrorMessage,
  type GradeResult,
  type PracticeCallApi,
  type PracticeCallView,
  type PracticeExchange,
} from '../practice-call';

import type { CallAudioCapture } from './audio';
import { TranscriptionChannel, type ChannelEvent } from './transcriber';
import {
  ANSWER_SILENCE_MS,
  answerReady,
  answerText,
  longEnough,
  nextCheckAt,
  pairTurns,
  questionText,
  speechMs,
  type CallSide,
  type CallTurn,
  type QuestionBlock,
} from './turns';

/** Where the call is. */
export type CallPhase = 'idle' | 'starting' | 'live' | 'paused' | 'ending' | 'ended';

/** A caption line: one turn's words on one side. */
export interface CaptionLine {
  id: string;
  text: string;
  /** Still being spoken or transcribed. */
  live: boolean;
}

/**
 * Feedback on one of the user's answers. It exists only once the answer is
 * complete (`answerReady`), and always starts with the user's own words.
 */
export interface FeedbackCard {
  key: string;
  question: string;
  /** The user's own answer, as transcribed: always shown first. */
  answer: string;
  state: 'checking' | 'graded' | 'saved' | 'failed';
  exchange: PracticeExchange | null;
  /** Why there's no grade (AI offline, network). */
  error: string | null;
}

/** What the controller keeps per question. */
interface BlockRecord {
  key: string;
  /** The answer text last sent to be graded. */
  submitted: string | null;
  exchangeId: string | null;
  inflight: Promise<void> | null;
  /** The answer changed while a grade was on its way. */
  dirty: boolean;
  card: FeedbackCard | null;
}

export type PracticeCallControllerApi = Pick<
  PracticeCallApi,
  'get' | 'transcription' | 'grade' | 'end'
>;

export interface PracticeCallControllerOptions {
  api: PracticeCallControllerApi;
  callId: string;
  initial?: PracticeCallView | null;
  audio: CallAudioCapture;
  connect: RealtimeConnector;
  now?: () => number;
  /** Silence after an answer before it's graded (ms). */
  silenceMs?: number;
  /** Waits (ms) between reconnect attempts. */
  reconnectDelays?: number[];
}

const CAPTION_LINES = 3;

/**
 * One practice call on screen (`docs/practice-call.md`). Starting gets two
 * transcription passes from the API, connects one OpenAI transcription
 * session per side and starts the desktop's capture: the call's sound (the
 * friend) and the microphone (the user), each streamed to its own session.
 * Turns from both sides are paired (`pairTurns`): the friend's turns are
 * the questions, the user's the answers. When an answer is complete
 * (`answerReady`: ~25 words or ~10 s, then ~2 s of silence), it's sent to
 * the API to be graded, and its card appears: the user's own answer first,
 * then the score, the corrections and the stronger answer. A question the
 * user didn't answer shows nothing during the call. Ending saves every
 * question and ends the call; the review is written on the server.
 *
 * Hard rule: no card, answer or hint about a question before the user has
 * answered it. The only path to a card is `submit`, and only `evaluate`
 * calls it, after `answerReady`.
 *
 * React reads it through `subscribe` / `getVersion` (useSyncExternalStore).
 */
export class PracticeCallController {
  readonly callId: string;
  view: PracticeCallView | null;
  phase: CallPhase = 'idle';
  /** Why the call couldn't start or carry on (capture refused, OpenAI's words). */
  error: string | null = null;
  /** OpenAI's last message, word for word, until dismissed. */
  banner: string | null = null;
  /** A side whose connection is being re-made. */
  reconnecting: CallSide | null = null;
  readonly levels: Record<CallSide, number> = { friend: 0, you: 0 };
  version = 0;

  private readonly api: PracticeCallControllerApi;
  private readonly audio: CallAudioCapture;
  private readonly now: () => number;
  private readonly silenceMs: number;
  private readonly reconnectDelays: number[];
  private readonly channels: Record<CallSide, TranscriptionChannel>;
  private readonly turns = new Map<string, CallTurn>();
  private readonly records = new Map<string, BlockRecord>();
  private readonly cardOrder: string[] = [];
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private timerAt: number | null = null;
  private disposed = false;
  private lastLevelNotify = 0;

  constructor(options: PracticeCallControllerOptions) {
    this.api = options.api;
    this.callId = options.callId;
    this.view = options.initial ?? null;
    this.audio = options.audio;
    this.now = options.now ?? (() => Date.now());
    this.silenceMs = options.silenceMs ?? ANSWER_SILENCE_MS;
    this.reconnectDelays = options.reconnectDelays ?? [1000, 2000, 4000];
    const handlers = {
      onEvent: (e: ChannelEvent) => this.onChannelEvent(e),
      onDropped: (side: CallSide) => void this.reconnect(side),
    };
    this.channels = {
      friend: new TranscriptionChannel('friend', options.connect, handlers, this.now),
      you: new TranscriptionChannel('you', options.connect, handlers, this.now),
    };
    if (this.view?.status === 'ENDED') this.phase = 'ended';
  }

  // -- For React ------------------------------------------------------------------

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

  /** Feedback cards, newest first: only for answers the user has given. */
  get cards(): FeedbackCard[] {
    return this.cardOrder
      .map((k) => this.records.get(k)?.card)
      .filter((c): c is FeedbackCard => !!c)
      .reverse();
  }

  /** The last few turns on one side, oldest first. */
  captions(side: CallSide): CaptionLine[] {
    return [...this.turns.values()]
      .filter((t) => t.side === side && (t.text.trim().length > 0 || !t.done))
      .sort((a, b) => a.start - b.start)
      .slice(-CAPTION_LINES)
      .map((t) => ({ id: t.id, text: t.text.trim(), live: !t.done }));
  }

  /** How many questions the friend has asked so far. */
  get questionsAsked(): number {
    return pairTurns([...this.turns.values()], this.now()).length;
  }

  dismissBanner(): void {
    this.banner = null;
    this.notify();
  }

  async load(): Promise<void> {
    try {
      this.view = await this.api.get(this.callId);
      if (this.view.status === 'ENDED') this.phase = 'ended';
    } catch (error) {
      if (!this.view) this.error = callErrorMessage(error);
    }
    this.notify();
  }

  // -- Start, pause, end ---------------------------------------------------------------

  /** Connects both sides and starts the capture. */
  async start(): Promise<void> {
    if (this.phase === 'starting' || this.phase === 'live' || this.phase === 'ending') return;
    if (this.phase === 'ended') return;
    this.phase = 'starting';
    this.error = null;
    this.notify();
    try {
      const support = await this.audio.supported();
      if (!support.supported)
        throw new Error(support.reason ?? 'This computer cannot hear a call.');
      const passes = await this.api.transcription(this.callId);
      await Promise.all([
        this.channels.friend.connect(passes.friend),
        this.channels.you.connect(passes.you),
      ]);
      if (this.disposed) return;
      await this.audio.start((side, pcm) => this.onAudio(side, pcm));
      this.phase = 'live';
    } catch (error) {
      this.closeChannels();
      this.phase = 'idle';
      this.error = callErrorMessage(error);
    }
    this.notify();
  }

  /** Stops listening; questions so far stay. Start goes on with new connections. */
  async pause(): Promise<void> {
    if (this.phase !== 'live') return;
    this.phase = 'paused';
    await this.audio.stop().catch(() => undefined);
    this.closeChannels();
    this.finishOpenTurns();
    this.evaluate();
    this.notify();
  }

  /**
   * Ends the call: stops listening, saves every question (a complete answer
   * is graded, anything else is only saved), and ends it on the server,
   * which writes the review.
   */
  async end(): Promise<void> {
    if (this.phase === 'ending' || this.phase === 'ended') return;
    this.phase = 'ending';
    this.notify();
    await this.audio.stop().catch(() => undefined);
    this.closeChannels();
    this.finishOpenTurns();
    this.clearTimer();
    const saves: Promise<void>[] = [];
    for (const block of this.blocks()) {
      const rec = this.record(block);
      const text = answerText(block);
      if (rec.inflight) {
        saves.push(rec.inflight);
        if (text !== rec.submitted) rec.dirty = true;
      } else if (rec.exchangeId === null || text !== rec.submitted) {
        saves.push(this.save(rec, block, { showCard: false }));
      }
    }
    await Promise.allSettled(saves);
    // Answers that grew while their grade was on its way.
    const late = this.blocks()
      .map((b) => ({ b, rec: this.record(b) }))
      .filter(({ b, rec }) => rec.dirty || answerText(b) !== rec.submitted)
      .map(({ b, rec }) => this.save(rec, b, { showCard: false }));
    await Promise.allSettled(late);
    try {
      this.view = await this.api.end(this.callId);
      this.phase = 'ended';
    } catch (error) {
      this.phase = 'paused';
      this.error = callErrorMessage(error);
    }
    this.notify();
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    this.clearTimer();
    this.closeChannels();
    await this.audio.stop().catch(() => undefined);
    this.listeners.clear();
  }

  // -- Audio and turns ----------------------------------------------------------------

  private onAudio(side: CallSide, pcm: Uint8Array): void {
    if (this.phase !== 'live') return;
    this.channels[side].send(pcm);
    const level = pcmLevel(pcm);
    this.levels[side] = Math.max(level, this.levels[side] * 0.7);
    const t = this.now();
    if (t - this.lastLevelNotify >= 100) {
      this.lastLevelNotify = t;
      this.notify();
    }
  }

  private closeChannels(): void {
    this.channels.friend.close();
    this.channels.you.close();
    this.reconnecting = null;
  }

  /** Turns cut off by a pause or a drop end now; their words won't come any more. */
  private finishOpenTurns(side?: CallSide): void {
    const t = this.now();
    for (const turn of this.turns.values()) {
      if (side && turn.side !== side) continue;
      if (turn.end === null) turn.end = t;
      turn.done = true;
    }
  }

  private onChannelEvent(e: ChannelEvent): void {
    if (e.type === 'error') {
      this.banner = e.message;
      this.notify();
      return;
    }
    let turn = this.turns.get(`${e.side}:${e.id}`);
    if (!turn) {
      const at = e.type === 'started' || e.type === 'stopped' ? e.at : this.now();
      turn = { side: e.side, id: e.id, start: at, end: null, text: '', done: false };
      this.turns.set(`${e.side}:${e.id}`, turn);
    }
    switch (e.type) {
      case 'started':
        turn.start = e.at;
        break;
      case 'stopped':
        turn.end = e.at;
        break;
      case 'delta':
        if (!turn.done) turn.text += e.text;
        break;
      case 'completed':
        turn.text = e.text;
        turn.done = true;
        turn.end ??= this.now();
        break;
      case 'failed':
        turn.done = true;
        turn.end ??= this.now();
        break;
    }
    this.evaluate();
    this.notify();
  }

  private async reconnect(side: CallSide): Promise<void> {
    if (this.phase !== 'live' || this.disposed) return;
    this.reconnecting = side;
    this.finishOpenTurns(side);
    this.evaluate();
    this.notify();
    for (const delay of [0, ...this.reconnectDelays]) {
      if (delay > 0) await new Promise((r) => setTimeout(r, delay));
      if (this.phase !== 'live' || this.disposed) return;
      try {
        const passes = await this.api.transcription(this.callId);
        await this.channels[side].connect(passes[side]);
        this.reconnecting = null;
        this.notify();
        return;
      } catch (error) {
        this.banner = callErrorMessage(error);
      }
    }
    this.reconnecting = null;
    this.error = 'Lost the connection to OpenAI. Press Start to listen again.';
    await this.audio.stop().catch(() => undefined);
    this.closeChannels();
    this.phase = 'paused';
    this.notify();
  }

  // -- Answers ------------------------------------------------------------------------

  private blocks(): QuestionBlock[] {
    return pairTurns([...this.turns.values()], this.now());
  }

  private record(block: QuestionBlock): BlockRecord {
    const first = block.question[0]!;
    const key = `${first.side}:${first.id}`;
    let rec = this.records.get(key);
    if (!rec) {
      rec = { key, submitted: null, exchangeId: null, inflight: null, dirty: false, card: null };
      this.records.set(key, rec);
    }
    return rec;
  }

  /**
   * Looks at every question: an answer that's complete is graded; one that
   * isn't yet gets a check when its silence will be long enough. The one
   * place that can make a card.
   */
  private evaluate(): void {
    if (this.phase === 'ending' || this.phase === 'ended' || this.disposed) return;
    const now = this.now();
    const blocks = this.blocks();
    let next: number | null = null;
    blocks.forEach((block, i) => {
      const rec = this.record(block);
      const text = answerText(block);
      const ends = block.answer.map((t) => t.end).filter((t): t is number => t !== null);
      const state = {
        text,
        speechMs: speechMs(block),
        lastSpeechEnd: ends.length > 0 ? Math.max(...ends) : null,
        busy: block.answer.some((t) => !t.done || t.end === null),
        closed: i < blocks.length - 1,
        now,
        silenceMs: this.silenceMs,
      };
      if (answerReady(state)) {
        if (text === rec.submitted) return;
        if (rec.inflight) {
          rec.dirty = true;
          return;
        }
        void this.save(rec, block, { showCard: true });
        return;
      }
      const at = nextCheckAt(state);
      if (at !== null) next = next === null ? at : Math.min(next, at);
    });
    this.schedule(next);
  }

  private schedule(at: number | null): void {
    if (at === this.timerAt) return;
    this.clearTimer();
    if (at === null) return;
    this.timerAt = at;
    this.timer = setTimeout(
      () => {
        this.timer = null;
        this.timerAt = null;
        this.evaluate();
        this.notify();
      },
      Math.max(0, at - this.now()) + 10,
    );
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.timerAt = null;
  }

  /**
   * Sends a question and the user's answer to the API. With `showCard`, the
   * answer is complete (`answerReady`): its card shows at once, "Checking
   * your answer…", then the grade. Without it (ending), nothing new shows.
   */
  private save(rec: BlockRecord, block: QuestionBlock, { showCard }: { showCard: boolean }) {
    const text = answerText(block);
    const question = questionText(block) || '(question not captured)';
    rec.submitted = text;
    rec.dirty = false;
    const long = longEnough(text, speechMs(block));
    if (showCard && long) {
      if (!rec.card) this.cardOrder.push(rec.key);
      rec.card = {
        key: rec.key,
        question,
        answer: text,
        state: 'checking',
        exchange: rec.card?.exchange ?? null,
        error: null,
      };
      this.notify();
    }
    const run = (async () => {
      let result: GradeResult | null = null;
      let error: string | null = null;
      try {
        result = await this.api.grade(this.callId, {
          question,
          answer: text,
          speechMs: speechMs(block),
          exchangeId: rec.exchangeId,
        });
        rec.exchangeId = result.exchange.id;
      } catch (e) {
        error = callErrorMessage(e);
      }
      rec.inflight = null;
      if (rec.card && rec.card.answer === text) {
        const exchange = result?.exchange ?? null;
        rec.card = {
          ...rec.card,
          exchange,
          state:
            exchange && exchange.score !== null
              ? 'graded'
              : (result?.gradeError ?? error)
                ? 'failed'
                : 'saved',
          error: result?.gradeError ?? error,
        };
      }
      if (error && !showCard) rec.submitted = null;
      if (rec.dirty) this.evaluate();
      this.notify();
    })();
    rec.inflight = run;
    return run;
  }
}
