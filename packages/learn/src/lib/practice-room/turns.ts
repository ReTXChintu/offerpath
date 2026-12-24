/**
 * Pairs the friend's turns (questions) with the user's turns (answers)
 * (`docs/practice-room.md`). The two voices come from two separate streams,
 * each transcribed on its own, so nobody has to tell voices apart: every
 * finished segment arrives already labelled with its side.
 *
 * - The friend's segments make up a question until it ends: the user starts
 *   speaking, or the friend stays quiet for a moment (the session's timer
 *   calls `endQuestion`).
 * - The user's segments after a question make up its answer, until the
 *   friend asks something else, "Done answering" is pressed, or the call ends.
 * - A short "okay" or "mm-hmm" from the friend while the user answers is
 *   listening, not a new question.
 * - The user talking before any question (small talk) is ignored.
 *
 * Pure: no timers, no network; the session turns its events into API calls.
 */

export type Side = 'guest' | 'owner';

export type PairEvent =
  | { type: 'question-started'; id: string }
  | { type: 'question-updated'; id: string; text: string }
  /** The question is complete: save it and ask for hints. */
  | { type: 'question-ended'; id: string; text: string }
  | { type: 'answer-updated'; id: string; text: string }
  /** The answer is complete: grade it. */
  | { type: 'answer-ended'; id: string; text: string };

export type Phase = 'idle' | 'asking' | 'answering';

/** "Okay", "mm-hmm", "right, got it": the friend listening, not asking. */
export function isBackchannel(text: string): boolean {
  const t = text.trim();
  if (t.length === 0) return true;
  if (t.includes('?')) return false;
  const words = t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
  return words.length <= 3;
}

function join(a: string, b: string): string {
  return [a.trim(), b.trim()].filter(Boolean).join(' ');
}

export class TurnPairer {
  phase: Phase = 'idle';
  private seq = 0;
  private current: { id: string; question: string; ended: boolean; answer: string } | null = null;

  constructor(private readonly newId: () => string = () => `q${++this.seq}`) {}

  /** The question being asked or answered now, if any. */
  get currentId(): string | null {
    return this.current?.id ?? null;
  }

  /** Whether the current question has ended (and is waiting for, or getting, an answer). */
  get questionEnded(): boolean {
    return this.current?.ended ?? false;
  }

  /** A finished, transcribed segment from one side. */
  segment(side: Side, text: string): PairEvent[] {
    const words = text.trim();
    if (!words) return [];
    return side === 'guest' ? this.guestSegment(words) : this.ownerSegment(words);
  }

  /**
   * Someone started speaking. The user starting ends the friend's question at
   * once (hints come sooner than waiting for a pause).
   */
  speechStarted(side: Side): PairEvent[] {
    if (side === 'owner' && this.phase === 'asking') return this.endQuestion();
    return [];
  }

  /** The friend's question is complete. */
  endQuestion(): PairEvent[] {
    const c = this.current;
    if (this.phase !== 'asking' || !c || c.ended || !c.question) return [];
    c.ended = true;
    return [{ type: 'question-ended', id: c.id, text: c.question }];
  }

  /** "Done answering", or the end of the call. */
  finishAnswer(): PairEvent[] {
    const c = this.current;
    if (this.phase !== 'answering' || !c) return [];
    this.phase = 'idle';
    this.current = null;
    return c.answer ? [{ type: 'answer-ended', id: c.id, text: c.answer }] : [];
  }

  /** The call ended: close whatever is open. */
  finish(): PairEvent[] {
    if (this.phase === 'asking') {
      const events = this.endQuestion();
      this.phase = 'idle';
      this.current = null;
      return events;
    }
    return this.finishAnswer();
  }

  private guestSegment(text: string): PairEvent[] {
    const c = this.current;
    if (this.phase === 'answering') {
      if (isBackchannel(text)) return [];
      return [...this.finishAnswer(), ...this.startQuestion(text)];
    }
    if (this.phase === 'asking' && c) {
      // Still asking: the question goes on. Once it has ended (a pause, and
      // no answer came) the friend is asking something else.
      if (!c.ended) {
        c.question = join(c.question, text);
        return [{ type: 'question-updated', id: c.id, text: c.question }];
      }
      return this.startQuestion(text);
    }
    return this.startQuestion(text);
  }

  private ownerSegment(text: string): PairEvent[] {
    const c = this.current;
    if (!c) return [];
    const events: PairEvent[] = [];
    if (this.phase === 'asking') {
      events.push(...this.endQuestion());
      this.phase = 'answering';
    }
    c.answer = join(c.answer, text);
    events.push({ type: 'answer-updated', id: c.id, text: c.answer });
    return events;
  }

  private startQuestion(text: string): PairEvent[] {
    const id = this.newId();
    this.current = { id, question: text, ended: false, answer: '' };
    this.phase = 'asking';
    return [
      { type: 'question-started', id },
      { type: 'question-updated', id, text },
    ];
  }
}
