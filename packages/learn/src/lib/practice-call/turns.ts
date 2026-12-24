import { FILLER_WORDS, isFillerTranscript } from '../live/voice-math';

/**
 * Practice call's turn logic, as pure functions (`docs/practice-call.md`).
 * Two channels mean no voiceprint and no diarization: every turn heard on
 * the system audio is the friend's (a question), every turn on the
 * microphone is the user's (an answer). These decide which answer goes with
 * which question, when an answer is complete enough to grade, and when a
 * microphone turn is really the friend's voice leaking in.
 *
 * Hard rule: nothing about a question is ever shown before the user has
 * answered it. `answerReady` is the gate.
 */

export type CallSide = 'friend' | 'you';

/** One turn on one side, on the wall clock (ms). */
export interface CallTurn {
  side: CallSide;
  /** OpenAI's item id (unique per side and connection). */
  id: string;
  start: number;
  /** Null while it's still being spoken. */
  end: number | null;
  text: string;
  /** The transcript is final (or failed). */
  done: boolean;
}

/** A graded answer needs at least this many real words... */
export const MIN_ANSWER_WORDS = 25;
/** ...or this much of the user's speech (ms)... */
export const MIN_ANSWER_SPEECH_MS = 10_000;
/** ...and then this much silence on the microphone (ms). */
export const ANSWER_SILENCE_MS = 2_000;

/** The words of `text` that aren't filler ("um", "okay", "haan"). */
export function realWords(text: string): number {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s'-]/gu, ' ')
    .replace(/['-]/g, '')
    .split(/\s+/)
    .filter((w) => w.length > 0 && !FILLER_WORDS.has(w)).length;
}

/** Long enough to be an answer: ~25 real words, or ~10 s of speech with some real words. */
export function longEnough(text: string, speechMs: number): boolean {
  const n = realWords(text);
  if (n === 0) return false;
  return n >= MIN_ANSWER_WORDS || speechMs >= MIN_ANSWER_SPEECH_MS;
}

/** What `answerReady` looks at. */
export interface AnswerState {
  text: string;
  speechMs: number;
  /** When the user last stopped speaking (wall ms); null before they spoke. */
  lastSpeechEnd: number | null;
  /** The user is speaking now, or a transcript of theirs is still coming. */
  busy: boolean;
  /** The friend has moved on to the next question. */
  closed: boolean;
  now: number;
  silenceMs?: number;
}

/**
 * Whether an answer is complete and may be graded and shown: long enough,
 * nothing of it still being spoken or transcribed, and then ~2 s of silence
 * on the microphone (or the friend has asked the next question).
 */
export function answerReady(s: AnswerState): boolean {
  if (s.busy || s.lastSpeechEnd === null) return false;
  if (!longEnough(s.text, s.speechMs)) return false;
  return s.closed || s.now - s.lastSpeechEnd >= (s.silenceMs ?? ANSWER_SILENCE_MS);
}

/** When to look again for `answerReady` (wall ms), or null when only new speech can change it. */
export function nextCheckAt(s: AnswerState): number | null {
  if (s.busy || s.lastSpeechEnd === null || s.closed) return null;
  if (!longEnough(s.text, s.speechMs)) return null;
  return s.lastSpeechEnd + (s.silenceMs ?? ANSWER_SILENCE_MS);
}

// -- Echo: the friend's voice in the microphone ---------------------------------

/** A mic turn overlapping a friend turn by at least this share of its length... */
export const ECHO_OVERLAP = 0.5;
/** ...whose words are mostly the friend's words, is the friend's. */
export const ECHO_SIMILARITY = 0.6;

function wordList(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0);
}

/** The share of `a`'s words that are also in `b` (0 when `a` has none). */
export function wordContainment(a: string, b: string): number {
  const words = wordList(a);
  if (words.length === 0) return 0;
  const other = new Set(wordList(b));
  return words.filter((w) => other.has(w)).length / words.length;
}

/**
 * Whether a microphone turn is the friend's voice coming out of the
 * speakers into the microphone (no headphones): it overlaps one of the
 * friend's turns for most of its length, and its words are mostly theirs.
 * Such a turn is dropped from the answer.
 */
export function isEcho(mic: CallTurn, friendTurns: readonly CallTurn[], now: number): boolean {
  if (mic.side !== 'you' || mic.text.trim().length === 0) return false;
  const micEnd = mic.end ?? now;
  const micLength = Math.max(1, micEnd - mic.start);
  let overlap = 0;
  let words = '';
  for (const f of friendTurns) {
    if (f.side !== 'friend') continue;
    const fEnd = f.end ?? now;
    const shared = Math.min(micEnd, fEnd) - Math.max(mic.start, f.start);
    if (shared <= 0) continue;
    overlap += shared;
    words += ` ${f.text}`;
  }
  return overlap / micLength >= ECHO_OVERLAP && wordContainment(mic.text, words) >= ECHO_SIMILARITY;
}

// -- Pairing ----------------------------------------------------------------------

/** A question (the friend's turns) and the user's answer (their turns after it). */
export interface QuestionBlock {
  question: CallTurn[];
  answer: CallTurn[];
}

/** A friend turn still being transcribed counts as a question once it's this long (ms): filler is shorter. */
export const QUESTION_MIN_PENDING_MS = 1_500;

/**
 * A friend turn that asks something: a transcript that isn't only filler
 * ("okay", "hmm"), or, while its words are still coming, a turn too long to
 * be filler.
 */
export function isQuestionTurn(t: CallTurn, now: number): boolean {
  if (t.side !== 'friend') return false;
  if (!t.done) return (t.end ?? now) - t.start >= QUESTION_MIN_PENDING_MS;
  return t.text.trim().length > 0 && !isFillerTranscript(t.text);
}

/**
 * Pairs each answer with the question before it, joining consecutive turns
 * from the same side, in order of when each turn started. A friend's filler
 * between parts of an answer ("okay", "mm") doesn't split it; anything the
 * user says before the first question isn't an answer. Echo turns are left
 * out.
 */
export function pairTurns(turns: readonly CallTurn[], now: number): QuestionBlock[] {
  const sorted = [...turns].sort((a, b) => a.start - b.start);
  const friend = sorted.filter((t) => t.side === 'friend');
  const blocks: QuestionBlock[] = [];
  for (const t of sorted) {
    if (t.side === 'friend') {
      if (!isQuestionTurn(t, now)) continue;
      const last = blocks[blocks.length - 1];
      if (last && last.answer.length === 0) last.question.push(t);
      else blocks.push({ question: [t], answer: [] });
    } else {
      const last = blocks[blocks.length - 1];
      if (!last) continue;
      if (t.done && isEcho(t, friend, now)) continue;
      last.answer.push(t);
    }
  }
  return blocks;
}

/** The question's words. */
export function questionText(block: QuestionBlock): string {
  return block.question
    .map((t) => t.text.trim())
    .filter(Boolean)
    .join(' ');
}

/** The answer's words, so far. */
export function answerText(block: QuestionBlock): string {
  return block.answer
    .map((t) => t.text.trim())
    .filter(Boolean)
    .join(' ');
}

/** How long the user spoke in the answer (ms). */
export function speechMs(block: QuestionBlock): number {
  return block.answer.reduce(
    (sum, t) => sum + (t.end === null ? 0 : Math.max(0, t.end - t.start)),
    0,
  );
}
