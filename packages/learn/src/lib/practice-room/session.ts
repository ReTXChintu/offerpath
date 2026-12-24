import { ApiError } from '../api';

import { isSmallTalk, roomErrorMessage, type RoomApi, type RoomExchange } from './api';
import { TurnPairer, type PairEvent, type Side } from './turns';

/**
 * What the owner sees during a practice-room call (`docs/practice-room.md`):
 * captions per side, and a card per question, with live hints while the
 * user answers and feedback once they're done. Turns from the transcribers
 * go through `TurnPairer`; its events become API calls.
 *
 * Live hints are asked for only while hints are on and the friend is
 * connected; the API checks the same and refuses otherwise.
 */

export type HintState =
  | { status: 'off' }
  | { status: 'loading' }
  | { status: 'ready'; topic: string; keyPoints: string[] }
  | { status: 'error'; message: string };

export type FeedbackState =
  | { status: 'waiting' }
  | { status: 'grading' }
  | { status: 'ready'; exchange: RoomExchange }
  | { status: 'error'; message: string };

export interface RoomCard {
  /** Local id (the pairer's). */
  id: string;
  question: string;
  questionDone: boolean;
  answer: string;
  exchangeId: string | null;
  hints: HintState;
  feedback: FeedbackState;
}

export interface SessionSnapshot {
  /** Oldest first. */
  cards: RoomCard[];
  captions: Record<Side, string>;
  speaking: Record<Side, boolean>;
  /** The user is answering a question now ("Done answering" shows). */
  answering: boolean;
  error: string | null;
}

export interface RoomSessionOptions {
  roomId: string;
  api: RoomApi;
  hintsEnabled: boolean;
  guestPresent: boolean;
  /** How long the friend must be quiet before their question counts as finished. */
  questionPauseMs?: number;
}

export class RoomSession {
  private readonly pairer = new TurnPairer();
  private readonly exchangeIds = new Map<string, Promise<string | null>>();
  private readonly pending = new Set<Promise<unknown>>();
  private listeners = new Set<(s: SessionSnapshot) => void>();
  private questionTimer: ReturnType<typeof setTimeout> | null = null;
  private hintsEnabled: boolean;
  private guestPresent: boolean;
  private snapshot: SessionSnapshot = {
    cards: [],
    captions: { guest: '', owner: '' },
    speaking: { guest: false, owner: false },
    answering: false,
    error: null,
  };

  constructor(private readonly options: RoomSessionOptions) {
    this.hintsEnabled = options.hintsEnabled;
    this.guestPresent = options.guestPresent;
  }

  get state(): SessionSnapshot {
    return this.snapshot;
  }

  subscribe(listener: (s: SessionSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => this.listeners.delete(listener);
  }

  setHintsEnabled(on: boolean): void {
    this.hintsEnabled = on;
  }

  setGuestPresent(present: boolean): void {
    this.guestPresent = present;
  }

  // -- From the transcribers ----------------------------------------------------------

  speechStarted(side: Side): void {
    if (side === 'guest') this.clearQuestionTimer();
    this.update({ speaking: { ...this.snapshot.speaking, [side]: true } });
    this.apply(this.pairer.speechStarted(side));
  }

  partial(side: Side, text: string): void {
    this.update({ captions: { ...this.snapshot.captions, [side]: text } });
  }

  segment(side: Side, text: string): void {
    this.update({
      captions: { ...this.snapshot.captions, [side]: text },
      speaking: { ...this.snapshot.speaking, [side]: false },
    });
    this.apply(this.pairer.segment(side, text));
    if (side === 'guest' && this.pairer.phase === 'asking' && !this.pairer.questionEnded) {
      this.clearQuestionTimer();
      this.questionTimer = setTimeout(
        () => this.apply(this.pairer.endQuestion()),
        this.options.questionPauseMs ?? 1_200,
      );
    }
  }

  /** "Done answering". */
  doneAnswering(): void {
    this.apply(this.pairer.finishAnswer());
  }

  /**
   * The call is ending: closes the open question or answer and waits until
   * every question is saved (the room can end then). Grading goes on, on
   * the server, and the review shows it when it's done.
   */
  async finish(): Promise<void> {
    this.clearQuestionTimer();
    this.apply(this.pairer.finish());
    await Promise.allSettled([...this.exchangeIds.values()]);
  }

  /** Waits for every call this session started, grading included. */
  async settled(): Promise<void> {
    while (this.pending.size > 0) await Promise.allSettled([...this.pending]);
  }

  // -- Pairing events to API calls --------------------------------------------------------

  private apply(events: PairEvent[]): void {
    for (const event of events) {
      switch (event.type) {
        case 'question-started':
          this.addCard(event.id);
          break;
        case 'question-updated':
          this.patchCard(event.id, { question: event.text });
          break;
        case 'question-ended':
          this.clearQuestionTimer();
          this.patchCard(event.id, { question: event.text, questionDone: true });
          this.saveQuestion(event.id, event.text);
          break;
        case 'answer-updated':
          this.patchCard(event.id, { answer: event.text });
          break;
        case 'answer-ended':
          this.patchCard(event.id, { answer: event.text, feedback: { status: 'grading' } });
          this.grade(event.id, event.text);
          break;
      }
    }
    this.update({ answering: this.pairer.phase === 'answering' });
  }

  private saveQuestion(cardId: string, question: string): void {
    const { api, roomId } = this.options;
    const wantHints = this.hintsEnabled && this.guestPresent;
    if (wantHints) this.patchCard(cardId, { hints: { status: 'loading' } });
    const saved = this.track(
      (async () => {
        let exchangeId: string;
        try {
          exchangeId = (await this.retrying(() => api.addQuestion(roomId, question))).id;
        } catch (error) {
          this.patchCard(cardId, {
            hints: { status: 'error', message: roomErrorMessage(error) },
          });
          return null;
        }
        this.patchCard(cardId, { exchangeId });
        if (!wantHints) return exchangeId;
        try {
          const hinted = await api.hints(roomId, exchangeId);
          if (isSmallTalk(hinted)) {
            this.removeCard(cardId);
            return null;
          }
          this.patchCard(cardId, {
            hints: { status: 'ready', topic: hinted.topic, keyPoints: hinted.keyPoints },
          });
        } catch (error) {
          this.patchCard(cardId, {
            hints: { status: 'error', message: roomErrorMessage(error) },
          });
        }
        return exchangeId;
      })(),
    );
    this.exchangeIds.set(cardId, saved);
  }

  private grade(cardId: string, answer: string): void {
    const { api, roomId } = this.options;
    this.track(
      (async () => {
        const exchangeId = await this.exchangeIds.get(cardId);
        if (!exchangeId) {
          // Small talk, or the question couldn't be saved.
          if (this.card(cardId)) {
            this.patchCard(cardId, {
              feedback: {
                status: 'error',
                message: "This question wasn't saved, so it can't be graded.",
              },
            });
          }
          return;
        }
        try {
          const graded = await api.answer(roomId, exchangeId, answer);
          if (isSmallTalk(graded)) {
            this.removeCard(cardId);
            return;
          }
          this.patchCard(cardId, { feedback: { status: 'ready', exchange: graded } });
        } catch (error) {
          this.patchCard(cardId, {
            feedback: { status: 'error', message: roomErrorMessage(error) },
          });
        }
      })(),
    );
  }

  /** Saving a question is retried: a lost question loses its feedback. */
  private async retrying<T>(call: () => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await call();
      } catch (error) {
        const retryable = !(error instanceof ApiError) || error.status === 0 || error.status >= 500;
        if (!retryable || attempt >= 2) throw error;
        await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
      }
    }
  }

  private track<T>(promise: Promise<T>): Promise<T> {
    this.pending.add(promise);
    void promise.finally(() => this.pending.delete(promise));
    return promise;
  }

  // -- State --------------------------------------------------------------------------

  private card(id: string): RoomCard | undefined {
    return this.snapshot.cards.find((c) => c.id === id);
  }

  private addCard(id: string): void {
    const card: RoomCard = {
      id,
      question: '',
      questionDone: false,
      answer: '',
      exchangeId: null,
      hints: { status: 'off' },
      feedback: { status: 'waiting' },
    };
    this.update({ cards: [...this.snapshot.cards, card] });
  }

  private patchCard(id: string, patch: Partial<RoomCard>): void {
    if (!this.card(id)) return;
    this.update({
      cards: this.snapshot.cards.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    });
  }

  private removeCard(id: string): void {
    this.update({ cards: this.snapshot.cards.filter((c) => c.id !== id) });
  }

  private clearQuestionTimer(): void {
    if (this.questionTimer) clearTimeout(this.questionTimer);
    this.questionTimer = null;
  }

  private update(patch: Partial<SessionSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const l of this.listeners) l(this.snapshot);
  }
}
