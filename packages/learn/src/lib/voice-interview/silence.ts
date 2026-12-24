/**
 * The end of a spoken answer: about two seconds of quiet after the person
 * has spoken for a while. Fed the microphone's loudness (RMS, 0-1) many
 * times a second; it learns the room's quiet level from the start and
 * counts anything clearly above it as speech.
 */
export interface SilenceOptions {
  /** Quiet this long after speech ends the answer. */
  silenceMs?: number;
  /** At least this much speech before quiet can end the answer. */
  minSpeechMs?: number;
  /** Loudness under this is never speech. */
  minLevel?: number;
  /** Speech is this many times louder than the room's quiet. */
  ratio?: number;
}

/** The first readings, which only learn the room's quiet. */
const CALIBRATION_MS = 250;
/** Louder than this is never the room's quiet. */
const MAX_FLOOR = 0.05;

export type SilenceState = 'waiting' | 'speaking' | 'pausing' | 'ended';

export class SilenceDetector {
  readonly silenceMs: number;
  private readonly minSpeechMs: number;
  private readonly minLevel: number;
  private readonly ratio: number;
  private floor: number | null = null;
  private startedAt: number | null = null;
  private lastAt: number | null = null;
  private speaking = false;
  /** When speech was first heard, and last heard. */
  firstSpeechAt: number | null = null;
  lastSpeechAt: number | null = null;
  /** How long the person has spoken in all. */
  voicedMs = 0;
  /** The longest quiet between two bits of speech. */
  longestGapMs = 0;
  private gapStart: number | null = null;
  state: SilenceState = 'waiting';

  constructor(options: SilenceOptions = {}) {
    this.silenceMs = options.silenceMs ?? 2_000;
    this.minSpeechMs = options.minSpeechMs ?? 600;
    this.minLevel = options.minLevel ?? 0.012;
    this.ratio = options.ratio ?? 2.5;
  }

  /** Whether a level counts as speech right now. */
  isSpeech(level: number): boolean {
    return level >= Math.max(this.minLevel, (this.floor ?? this.minLevel) * this.ratio);
  }

  /** One loudness reading at `atMs`; returns the state after it. */
  feed(level: number, atMs: number): SilenceState {
    if (this.state === 'ended') return this.state;
    const dt = this.lastAt === null ? 0 : Math.max(0, atMs - this.lastAt);
    this.lastAt = atMs;
    this.startedAt ??= atMs;
    // The first readings are the room: they set the quiet level (anything
    // loud is already speech: some people answer at once).
    if (atMs - this.startedAt < CALIBRATION_MS && level < MAX_FLOOR) {
      this.floor = this.floor === null ? level : Math.max(this.floor, level);
      return this.state;
    }
    const speech = this.isSpeech(level);
    if (!speech) {
      // The room's quiet, followed slowly; the very first readings set it.
      this.floor = Math.min(
        MAX_FLOOR,
        this.floor === null ? level : this.floor * 0.97 + level * 0.03,
      );
    }
    if (speech) {
      if (this.speaking) this.voicedMs += dt;
      this.firstSpeechAt ??= atMs;
      if (this.gapStart !== null) {
        this.longestGapMs = Math.max(this.longestGapMs, atMs - this.gapStart);
        this.gapStart = null;
      }
      this.lastSpeechAt = atMs;
      this.speaking = true;
      this.state = 'speaking';
      return this.state;
    }
    if (this.speaking) {
      this.speaking = false;
      this.gapStart = atMs;
    }
    if (this.lastSpeechAt === null) return (this.state = 'waiting');
    if (this.voicedMs >= this.minSpeechMs && atMs - this.lastSpeechAt >= this.silenceMs) {
      this.state = 'ended';
      return this.state;
    }
    this.state = 'pausing';
    return this.state;
  }

  /** Whether any speech was heard. */
  get heard(): boolean {
    return this.firstSpeechAt !== null;
  }

  /** From the first speech to the last. */
  get speechMs(): number {
    return this.firstSpeechAt !== null && this.lastSpeechAt !== null
      ? this.lastSpeechAt - this.firstSpeechAt
      : 0;
  }
}
