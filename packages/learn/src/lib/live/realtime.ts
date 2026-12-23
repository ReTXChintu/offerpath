import { toBase64 } from './voice-math';

/**
 * Live practice talks to OpenAI Realtime directly (`docs/live-practice.md`):
 * the app streams the microphone up a WebSocket and OpenAI streams the
 * answers back. This file has the socket behind an interface (tests use a
 * fake), the events the app sends, and `LiveConversation`, which turns
 * OpenAI's events into captions and question-and-answer cards. A port of
 * the phone's `realtime_client.dart`.
 */

/** One open connection to OpenAI Realtime. */
export interface RealtimeSocket {
  /** Sends one JSON event. */
  send(data: string): void;
  /** Closes the connection (from this side). */
  close(): void;
}

/** What a socket reports: each server event (JSON text), and its closing. */
export interface RealtimeHandlers {
  onMessage(data: string): void;
  onClose(): void;
}

/** Opens a socket to `url` with the client secret; rejects when the handshake fails. */
export type RealtimeConnector = (
  url: string,
  clientSecret: string,
  handlers: RealtimeHandlers,
) => Promise<RealtimeSocket>;

/**
 * The WebSocket subprotocols a browser authenticates with. A browser can't
 * set an `Authorization` header on a WebSocket, so OpenAI takes the key as a
 * subprotocol, `openai-insecure-api-key.<key>`, next to `realtime` (what
 * openai-node's `OpenAIRealtimeWebSocket` sends for GA sessions). The key is
 * the short-lived `ek_` client secret the API minted for this session, never
 * the user's OpenAI key. No `openai-beta.realtime-v1`: the session is GA.
 */
export function realtimeProtocols(clientSecret: string): string[] {
  return ['realtime', `openai-insecure-api-key.${clientSecret}`];
}

/** `RealtimeConnector` on the browser's WebSocket. */
export const connectBrowserRealtime: RealtimeConnector = (url, clientSecret, handlers) =>
  new Promise((resolve, reject) => {
    let socket: WebSocket;
    try {
      socket = new WebSocket(url, realtimeProtocols(clientSecret));
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
      return;
    }
    let open = false;
    const timer = setTimeout(() => {
      if (open) return;
      socket.close();
      reject(new Error('OpenAI took too long to answer.'));
    }, 15_000);
    socket.onopen = () => {
      open = true;
      clearTimeout(timer);
      resolve({
        send: (data) => {
          if (socket.readyState === WebSocket.OPEN) socket.send(data);
        },
        close: () => socket.close(1000),
      });
    };
    socket.onmessage = (event: MessageEvent) => {
      if (typeof event.data === 'string') handlers.onMessage(event.data);
    };
    socket.onerror = () => {
      if (!open) {
        clearTimeout(timer);
        reject(new Error('The connection to OpenAI failed.'));
      }
    };
    socket.onclose = () => {
      clearTimeout(timer);
      if (open) handlers.onClose();
      else reject(new Error('OpenAI closed the connection.'));
    };
  });

/** `input_audio_buffer.append` with `pcm` as base64. */
export function appendAudioEvent(pcm: Uint8Array): Record<string, unknown> {
  return { type: 'input_audio_buffer.append', audio: toBase64(pcm) };
}

/** What an answer is asked for: a spoken turn (its audio item, by id) or text (typed, or an older connection's transcript). */
export type AnswerInput = { itemId: string } | { text: string };

/** The metadata key that ties a response to the request that asked for it. */
export const ANSWER_REQUEST_KEY = 'offerpath_request';

/**
 * Asks for an answer to exactly `inputs`: an out-of-band response
 * (`conversation: 'none'`) whose input is the interviewer's turn(s), by
 * reference to their audio items, after an optional note with the earlier
 * questions. The session never answers by itself (`create_response: false`),
 * and the rest of the conversation (the user's own words above all) is never
 * part of the answer's input. `metadata` comes back on `response.created`
 * and `response.done`, so the answer finds its turns.
 */
export function answerRequestEvent(
  requestId: string,
  inputs: AnswerInput[],
  context: string | null = null,
): Record<string, unknown> {
  return {
    type: 'response.create',
    response: {
      conversation: 'none',
      output_modalities: ['text'],
      metadata: { [ANSWER_REQUEST_KEY]: requestId },
      input: [
        ...(context
          ? [{ type: 'message', role: 'system', content: [{ type: 'input_text', text: context }] }]
          : []),
        ...inputs.map((i) =>
          'itemId' in i
            ? { type: 'item_reference', id: i.itemId }
            : { type: 'message', role: 'user', content: [{ type: 'input_text', text: i.text }] },
        ),
      ],
    },
  };
}

/** Stops an answer being written (`response_id` is needed: it isn't in the default conversation). */
export function cancelResponseEvent(responseId: string): Record<string, unknown> {
  return { type: 'response.cancel', response_id: responseId };
}

/** How many earlier answers go with a request, for follow-ups. */
export const ANSWER_CONTEXT_EXCHANGES = 3;

/**
 * The note before a turn: the last few questions and answers of this
 * practice, so "solve that one now" or "and how did you test it?" make
 * sense. Null when there are none.
 */
export function answerContext(
  earlier: readonly { question: string; answer: string }[],
): string | null {
  const recent = earlier
    .filter((e) => e.question.trim().length > 0 && e.answer.trim().length > 0)
    .slice(-ANSWER_CONTEXT_EXCHANGES);
  if (recent.length === 0) return null;
  return [
    "Earlier in this practice (context for follow-ups only; don't answer these again):",
    ...recent.map((e) => `Q: ${e.question.trim()}\nA: ${e.answer.trim().slice(0, 500)}`),
    "Answer only the interviewer's turn that follows.",
  ].join('\n\n');
}

/** The model's reply when what was said isn't a question (`LIVE_SKIP`). */
export function isNotAQuestion(answer: string): boolean {
  const t = answer.trim();
  return t.length === 0 || t === '-';
}

/** How long (ms) a finished answer waits for its question's transcript before it's saved without it. */
export const LIVE_TRANSCRIPT_WAIT_MS = 8000;

/** What a saved exchange says when the question's words weren't caught. */
export const LIVE_QUESTION_NOT_CAPTURED = '(question not captured)';

/** What's being heard: nobody, someone ("Listening…"), or they stopped ("Thinking…"). */
export type LiveSpeech = 'quiet' | 'hearing' | 'thinking';

export type LiveSaveState = 'none' | 'saving' | 'saved' | 'failed';

/** Who spoke a turn. The account owner is the interviewee for the whole session. */
export type LiveRole = 'interviewer' | 'interviewee';

/**
 * Why a turn has its role: the voice check, too short to check, no
 * voiceprint, a correction, or typed. `filler`: too short and only "yes",
 * "okay", "hmm", ...: not answered, whoever said it.
 */
export type LiveTurnReason = 'voice' | 'short' | 'noVoice' | 'filler' | 'corrected' | 'typed';

/** One spoken (or typed) turn: a user item in OpenAI's conversation. */
export class LiveTurn {
  /** The mean similarity with the user's voice; null when it wasn't checked. */
  score: number | null = null;
  /** The mean similarity with the partner's voice; null when their voice isn't known. */
  partnerScore: number | null = null;
  reason: LiveTurnReason | null = null;

  constructor(
    readonly itemId: string | null = null,
    /** The transcript so far. */
    public text = '',
    /** The transcript is complete (or failed: nothing more is coming). */
    public done = false,
    /** Null while it isn't known yet (the voice check is running), and for filler. */
    public role: LiveRole | null = null,
  ) {}

  /** Not answered: the user's own words, or filler. */
  get unanswered(): boolean {
    return this.role === 'interviewee' || this.reason === 'filler';
  }
}

/** One answer on screen, and the turns it answers. */
export class LiveCard {
  readonly turns: LiveTurn[] = [];
  answer = '';
  /** The model finished (or the connection dropped mid-answer). */
  answerDone = false;
  /** Handed over to be saved. */
  finished = false;
  save: LiveSaveState = 'none';
  saveError: string | null = null;
  /** The saved exchange's id. */
  exchangeId: string | null = null;
  /** The question as it was saved (a late transcript updates it). */
  savedQuestion: string | null = null;

  constructor(
    /** Local; unique on this screen. */
    readonly id: string,
    readonly responseId: string | null = null,
  ) {}

  /** Every turn it answers turned out to be the user's ("That was me"): it isn't shown or kept. */
  get hidden(): boolean {
    return this.turns.length > 0 && this.turns.every((t) => t.role === 'interviewee');
  }

  /** The question as heard so far (several turns when they were answered together). */
  get question(): string {
    return this.turns
      .map((t) => t.text.trim())
      .filter((t) => t.length > 0)
      .join(' ');
  }

  /** Every turn's transcript is in. */
  get questionDone(): boolean {
    return this.turns.every((t) => t.done);
  }

  /** There's something to show: not empty and not the "not a question" reply. */
  get hasAnswer(): boolean {
    return !isNotAQuestion(this.answer);
  }
}

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

/**
 * Turns OpenAI Realtime's server events into captions and cards. Every
 * answer becomes a card once it has real text; a reply of exactly `-` (not
 * a question) never shows. A card's question is exactly the turns its answer
 * was asked for (`expectAnswer`, matched by the response's metadata). A
 * finished card goes to `onFinished` (to be saved) when its question's
 * transcript is in, or after `transcriptWait` ms with what was heard so far;
 * a transcript that comes later still goes to `onQuestionChanged`.
 */
export class LiveConversation {
  /** Oldest first, including cards with nothing to show yet. */
  readonly cards: LiveCard[] = [];
  /** The live caption: the newest turn's transcript. */
  caption = '';
  speech: LiveSpeech = 'quiet';

  private readonly turns = new Map<string, LiveTurn>();
  /** Spoken turns, oldest first (the last 100). */
  private readonly lines: LiveTurn[] = [];
  /** The answers asked for and not started yet, in order: their request id and turns. */
  private readonly expected: { requestId: string; turns: LiveTurn[] }[] = [];
  /** Waiting for transcripts (`whenTranscribed`). */
  private readonly transcriptWaiters = new Set<() => void>();
  private readonly byResponse = new Map<string, LiveCard>();
  private readonly waits = new Map<LiveCard, ReturnType<typeof setTimeout>>();
  private current: LiveCard | null = null;
  private n = 0;
  private disposed = false;

  constructor(
    private readonly options: {
      onChanged: () => void;
      onFinished: (card: LiveCard) => void;
      /** A finished card's question changed (its transcript came after it was handed over). */
      onQuestionChanged?: (card: LiveCard) => void;
      /** An `error` event (or a failed response): OpenAI's message as it is, and its code. */
      onError: (message: string, code: string | null) => void;
      /**
       * Whose voice each spoken turn is gets decided outside (`setRole`);
       * until then a turn's role is unknown. Without it every turn is the
       * interviewer's.
       */
      checksSpeakers?: boolean;
      transcriptWait?: number;
    },
  ) {}

  /** The cards worth showing, oldest first. */
  get visibleCards(): LiveCard[] {
    return this.cards.filter((c) => c.hasAnswer && !c.hidden);
  }

  /** The finished questions and answers on screen, oldest first (context for the next answer). */
  get answered(): { question: string; answer: string }[] {
    return this.cards
      .filter((c) => c.answerDone && c.hasAnswer && !c.hidden)
      .map((c) => ({ question: c.question, answer: c.answer }));
  }

  /** The cards that answer `turn`. */
  cardsFor(turn: LiveTurn): LiveCard[] {
    return this.cards.filter((c) => c.turns.includes(turn));
  }

  /** Resolves when every one of `turns` has its transcript, or after `ms`. */
  whenTranscribed(turns: LiveTurn[], ms: number): Promise<void> {
    if (turns.every((t) => t.done) || this.disposed) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.transcriptWaiters.delete(check);
        resolve();
      };
      const check = () => {
        if (turns.every((t) => t.done) || this.disposed) done();
      };
      const timer = setTimeout(done, ms);
      this.transcriptWaiters.add(check);
    });
  }

  /** An answer is being written now. */
  get answering(): boolean {
    return this.current !== null;
  }

  /** What's been said, oldest first: spoken turns with words. */
  get transcript(): LiveTurn[] {
    return this.lines.filter((t) => t.text.trim().length > 0);
  }

  /** The spoken turn `itemId` (created when it's new). */
  turn(itemId: unknown): LiveTurn | null {
    return this.turnFor(itemId);
  }

  /**
   * Who spoke `itemId`, and why it's thought so. The interviewee's turns
   * (and filler, whose role stays unknown) are never answered.
   */
  setRole(
    itemId: unknown,
    role: LiveRole | null,
    reason: LiveTurnReason,
    scores: { score?: number | null; partnerScore?: number | null } = {},
  ): void {
    const turn = this.turnFor(itemId);
    if (!turn) return;
    turn.role = role;
    turn.reason = reason;
    if (scores.score !== undefined) turn.score = scores.score;
    if (scores.partnerScore !== undefined) turn.partnerScore = scores.partnerScore;
    if (turn.unanswered && this.speech === 'thinking' && !this.current) this.speech = 'quiet';
    this.options.onChanged();
  }

  /** An answer was asked for `turns` with `requestId`: the response with that id in its metadata is theirs. */
  expectAnswer(requestId: string, turns: LiveTurn[]): void {
    this.expected.push({ requestId, turns });
  }

  /** The answer asked for with `requestId` was refused: its turns, to ask again. */
  withdrawExpected(requestId: string): LiveTurn[] {
    const i = this.expected.findIndex((e) => e.requestId === requestId);
    if (i < 0) return [];
    return this.expected.splice(i, 1)[0]?.turns ?? [];
  }

  handleEvent(e: Json): void {
    if (this.disposed) return;
    switch (e.type) {
      case 'input_audio_buffer.speech_started':
        this.speech = 'hearing';
        break;
      case 'input_audio_buffer.speech_stopped':
        this.speech = 'thinking';
        break;
      case 'input_audio_buffer.committed':
        this.turnFor(e.item_id);
        if (this.speech === 'hearing') this.speech = 'thinking';
        break;
      case 'conversation.item.created':
      case 'conversation.item.added':
      case 'conversation.item.done':
        this.onItem(e.item);
        break;
      case 'conversation.item.input_audio_transcription.delta': {
        const turn = this.turnFor(e.item_id);
        const delta = str(e.delta);
        if (turn && !turn.done && delta !== null) {
          turn.text += delta;
          this.caption = turn.text;
        }
        break;
      }
      case 'conversation.item.input_audio_transcription.completed': {
        const turn = this.turnFor(e.item_id);
        if (turn) {
          const transcript = str(e.transcript);
          if (transcript !== null) turn.text = transcript.trim();
          turn.done = true;
          if (turn.text.length > 0) this.caption = turn.text;
          this.transcriptIn(turn);
        }
        break;
      }
      case 'conversation.item.input_audio_transcription.failed': {
        const turn = this.turnFor(e.item_id);
        if (turn) {
          turn.done = true;
          this.transcriptIn(turn);
        }
        break;
      }
      case 'response.created':
        this.onResponseCreated(e.response);
        break;
      case 'response.output_text.delta':
      case 'response.text.delta':
      case 'response.output_audio_transcript.delta':
      case 'response.audio_transcript.delta': {
        const card = this.cardFor(e.response_id);
        const delta = str(e.delta);
        if (card && !card.answerDone && delta !== null) card.answer += delta;
        break;
      }
      case 'response.output_text.done':
      case 'response.text.done':
      case 'response.output_audio_transcript.done':
      case 'response.audio_transcript.done': {
        const card = this.cardFor(e.response_id);
        if (card) {
          const text = str(e.text) ?? str(e.transcript);
          if (text !== null && text.trim().length > 0) card.answer = text;
          this.complete(card);
        }
        break;
      }
      case 'response.done':
        this.onResponseDone(e.response);
        break;
      case 'error': {
        const err = isObject(e.error) ? e.error : {};
        const message = str(err.message);
        this.options.onError(
          message && message.trim().length > 0 ? message : 'OpenAI reported an error.',
          err.code === undefined || err.code === null ? null : String(err.code),
        );
        break;
      }
      default:
        return;
    }
    this.options.onChanged();
  }

  /** A typed question (always the interviewer's). */
  addTyped(text: string): LiveTurn {
    const turn = new LiveTurn(null, text, true, 'interviewer');
    turn.reason = 'typed';
    return turn;
  }

  /**
   * The connection dropped: an answer being written is kept as it is (and
   * saved), and turns nobody answered are forgotten.
   */
  interrupt(): void {
    if (this.current) this.complete(this.current);
    for (const card of [...this.byResponse.values()]) {
      if (!card.answerDone) this.complete(card);
    }
    this.expected.length = 0;
    this.speech = 'quiet';
    this.options.onChanged();
  }

  /** Hands over every finished card now, without waiting for transcripts (the session is ending). */
  finishAll(): void {
    this.interrupt();
    for (const card of [...this.cards]) {
      if (card.answerDone && card.hasAnswer) this.finish(card);
    }
  }

  dispose(): void {
    this.disposed = true;
    for (const t of this.waits.values()) clearTimeout(t);
    this.waits.clear();
    for (const check of [...this.transcriptWaiters]) check();
  }

  private turnFor(itemId: unknown): LiveTurn | null {
    if (typeof itemId !== 'string' || itemId.length === 0) return null;
    const known = this.turns.get(itemId);
    if (known) return known;
    const turn = new LiveTurn(
      itemId,
      '',
      false,
      this.options.checksSpeakers ? null : 'interviewer',
    );
    this.turns.set(itemId, turn);
    this.lines.push(turn);
    if (this.lines.length > 100) this.lines.shift();
    return turn;
  }

  /** A user audio item (beta `conversation.item.created`, GA `.added` / `.done`) is a turn. */
  private onItem(item: unknown): void {
    if (!isObject(item) || item.role !== 'user' || !Array.isArray(item.content)) return;
    const audio = item.content.filter(isObject).find((c) => c.type === 'input_audio');
    if (!audio) return;
    const turn = this.turnFor(item.id);
    const transcript = str(audio.transcript);
    if (turn && !turn.done && transcript !== null && transcript.trim().length > 0) {
      turn.text = transcript.trim();
      turn.done = true;
      this.transcriptIn(turn);
    }
  }

  private onResponseCreated(response: unknown): void {
    const r = isObject(response) ? response : {};
    const id = codeOf(r.id);
    if (id !== null && this.byResponse.has(id)) return;
    const card = new LiveCard(`c${this.n++}`, id);
    const requestId = isObject(r.metadata) ? str(r.metadata[ANSWER_REQUEST_KEY]) : null;
    const i = requestId === null ? 0 : this.expected.findIndex((e) => e.requestId === requestId);
    const expected = i >= 0 ? this.expected.splice(i, 1)[0] : undefined;
    if (expected) card.turns.push(...expected.turns);
    if (id !== null) this.byResponse.set(id, card);
    this.current = card;
    this.cards.push(card);
    this.speech = this.speech === 'hearing' ? 'hearing' : 'thinking';
  }

  private onResponseDone(response: unknown): void {
    const r = isObject(response) ? response : {};
    const card = this.cardFor(r.id);
    if (r.status === 'failed') {
      const details = isObject(r.status_details) ? r.status_details : {};
      const error = isObject(details.error) ? details.error : null;
      const message = error ? str(error.message) : null;
      if (message && message.trim().length > 0) {
        this.options.onError(message, codeOf(error?.code));
      }
    }
    if (card) {
      if (card.answer.trim().length === 0) card.answer = outputText(r.output);
      this.complete(card);
    }
    if (this.speech === 'thinking') this.speech = 'quiet';
  }

  private cardFor(responseId: unknown): LiveCard | null {
    if (typeof responseId === 'string') {
      const card = this.byResponse.get(responseId);
      if (card) return card;
    }
    return this.current;
  }

  private complete(card: LiveCard): void {
    if (card.answerDone) return;
    card.answerDone = true;
    if (this.current === card) this.current = null;
    if (!card.hasAnswer) {
      remove(this.cards, card);
      if (card.responseId !== null) this.byResponse.delete(card.responseId);
      return;
    }
    if (card.questionDone) {
      this.finish(card);
    } else {
      this.waits.set(
        card,
        setTimeout(() => {
          this.waits.delete(card);
          if (this.disposed) return;
          this.finish(card);
          this.options.onChanged();
        }, this.options.transcriptWait ?? LIVE_TRANSCRIPT_WAIT_MS),
      );
    }
  }

  private transcriptIn(turn: LiveTurn): void {
    for (const card of this.cards) {
      if (!card.turns.includes(turn)) continue;
      if (card.finished) {
        this.options.onQuestionChanged?.(card);
      } else if (card.answerDone && card.questionDone) {
        this.finish(card);
      }
    }
    for (const check of [...this.transcriptWaiters]) check();
  }

  private finish(card: LiveCard): void {
    if (card.finished) return;
    card.finished = true;
    const wait = this.waits.get(card);
    if (wait !== undefined) clearTimeout(wait);
    this.waits.delete(card);
    this.options.onFinished(card);
  }
}

/** The text in a finished response's output items. */
function outputText(output: unknown): string {
  if (!Array.isArray(output)) return '';
  const parts: string[] = [];
  for (const item of output.filter(isObject)) {
    if (!Array.isArray(item.content)) continue;
    for (const c of item.content.filter(isObject)) {
      const text = str(c.text) ?? str(c.transcript);
      if (text !== null) parts.push(text);
    }
  }
  return parts.join('');
}

/** An id or a code as a string; null when it's missing. */
function codeOf(value: unknown): string | null {
  return value === undefined || value === null ? null : String(value);
}

function remove<T>(list: T[], item: T): void {
  const i = list.indexOf(item);
  if (i >= 0) list.splice(i, 1);
}
