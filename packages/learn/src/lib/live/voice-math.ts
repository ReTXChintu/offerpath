/**
 * The audio arithmetic behind recognising the user's voice
 * (`docs/live-practice.md`, "Your voice"): PCM16 to float samples,
 * resampling the microphone's 24 kHz to the speaker model's 16 kHz, trimming
 * silence, and comparing embeddings. A port of the phone's
 * `voice_math.dart`, step for step, so a voiceprint recorded on the phone and
 * a turn heard on the laptop are measured alike.
 */

/** The speaker model's sample rate. */
export const SPEAKER_SAMPLE_RATE = 16_000;

/** What OpenAI Realtime takes: PCM16 mono at 24 kHz. */
export const REALTIME_SAMPLE_RATE = 24_000;

/** 100 ms of PCM16 mono at 24 kHz. */
export const REALTIME_CHUNK_BYTES = (REALTIME_SAMPLE_RATE * 2) / 10;

/** Little-endian PCM16 as samples in [-1, 1]. An odd last byte is ignored. */
export function pcm16ToFloat(bytes: Uint8Array): Float32Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const n = Math.floor(bytes.byteLength / 2);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = view.getInt16(i * 2, true) / 32768;
  return out;
}

/** Samples in [-1, 1] as little-endian PCM16 (clamped). */
export function floatToPcm16(samples: Float32Array): Uint8Array {
  const out = new Uint8Array(samples.length * 2);
  const view = new DataView(out.buffer);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i] ?? 0));
    view.setInt16(i * 2, s < 0 ? Math.round(s * 32768) : Math.round(s * 32767), true);
  }
  return out;
}

/**
 * `input` at `fromRate` resampled to `toRate` by linear interpolation.
 * Output sample i sits at input position `i * fromRate / toRate`.
 */
export function resampleLinear(
  input: Float32Array,
  fromRate: number,
  toRate: number,
): Float32Array {
  if (fromRate <= 0 || toRate <= 0) throw new RangeError('Sample rates must be positive');
  if (fromRate === toRate || input.length === 0) return Float32Array.from(input);
  const outLength = Math.floor((input.length * toRate) / fromRate);
  const out = new Float32Array(outLength);
  const last = input.length - 1;
  for (let i = 0; i < outLength; i++) {
    // Integer arithmetic for the position keeps it exact for 24k -> 16k.
    const pos = i * fromRate;
    const i0 = Math.floor(pos / toRate);
    const frac = (pos - i0 * toRate) / toRate;
    const a = input[i0 > last ? last : i0] ?? 0;
    const b = input[i0 + 1 > last ? last : i0 + 1] ?? 0;
    out[i] = a + (b - a) * frac;
  }
  return out;
}

/** The root mean square of `samples`, 0 for none. */
export function rms(samples: ArrayLike<number>): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i] ?? 0;
    sum += s * s;
  }
  return Math.sqrt(sum / samples.length);
}

/**
 * `samples` without the quiet at either end. A 20 ms frame counts as sound
 * when its RMS is at least a tenth of the loudest frame's (and above a
 * floor); 100 ms either side of the sound is kept. Empty when nothing is
 * above the floor.
 */
export function trimSilence(
  samples: Float32Array,
  { sampleRate = SPEAKER_SAMPLE_RATE, floor = 0.003 }: { sampleRate?: number; floor?: number } = {},
): Float32Array {
  const frame = Math.floor(sampleRate / 50);
  if (frame <= 0 || samples.length < frame) return new Float32Array(0);
  const frames = Math.floor(samples.length / frame);
  const levels: number[] = [];
  for (let f = 0; f < frames; f++) levels.push(rms(samples.subarray(f * frame, (f + 1) * frame)));
  const loudest = Math.max(...levels);
  const threshold = Math.max(floor, loudest * 0.1);
  const first = levels.findIndex((l) => l >= threshold);
  if (first < 0) return new Float32Array(0);
  let lastFrame = levels.length - 1;
  while (lastFrame >= 0 && (levels[lastFrame] ?? 0) < threshold) lastFrame--;
  const pad = Math.floor(sampleRate / 10);
  const start = Math.max(0, first * frame - pad);
  const end = Math.min(samples.length, (lastFrame + 1) * frame + pad);
  return samples.slice(start, end);
}

/** `v` scaled to length 1 (all zeros stays all zeros). */
export function l2Normalize(v: ArrayLike<number>): Float32Array {
  let sum = 0;
  for (let i = 0; i < v.length; i++) sum += (v[i] ?? 0) ** 2;
  const norm = Math.sqrt(sum);
  const out = new Float32Array(v.length);
  if (norm === 0) return out;
  for (let i = 0; i < v.length; i++) out[i] = (v[i] ?? 0) / norm;
  return out;
}

/** The cosine similarity of a and b, -1 to 1; 0 when either is all zeros or their lengths differ. */
export function cosineSimilarity(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

/** The voiceprint of several embeddings: each normalised, averaged, and the average normalised. */
export function averageVoiceprint(embeddings: ArrayLike<number>[]): Float32Array {
  const first = embeddings[0];
  if (!first) throw new RangeError('No embeddings');
  const dim = first.length;
  if (embeddings.some((e) => e.length !== dim)) throw new RangeError('Embeddings differ in length');
  const sum = new Float64Array(dim);
  for (const e of embeddings) {
    const n = l2Normalize(e);
    for (let i = 0; i < dim; i++) sum[i] = (sum[i] ?? 0) + (n[i] ?? 0);
  }
  for (let i = 0; i < dim; i++) sum[i] = (sum[i] ?? 0) / embeddings.length;
  return l2Normalize(sum);
}

/** Why a recording can't be used. */
export type TakeProblem = 'tooShort' | 'tooQuiet';

/**
 * Checks speech that `trimSilence` kept: at least `minSeconds` long and loud
 * enough (RMS of at least `minRms`, about -40 dBFS). Null when it's fine.
 */
export function checkTake(
  speech: Float32Array,
  {
    sampleRate = SPEAKER_SAMPLE_RATE,
    minSeconds = 2,
    minRms = 0.01,
  }: { sampleRate?: number; minSeconds?: number; minRms?: number } = {},
): TakeProblem | null {
  if (speech.length === 0) return 'tooQuiet';
  if (rms(speech) < minRms) return 'tooQuiet';
  if (speech.length < minSeconds * sampleRate) return 'tooShort';
  return null;
}

/**
 * A turn is checked against the voiceprint in windows this long (ms), one
 * starting every `SPEAKER_WINDOW_HOP_MS`: a single score for the whole turn
 * blends both voices when the partner and the user speak without a pause.
 */
export const SPEAKER_WINDOW_MS = 1500;
export const SPEAKER_WINDOW_HOP_MS = 750;

/**
 * At most this many windows are checked per turn (spread evenly, first and
 * last included), so a long answer doesn't hold up the next question.
 */
export const SPEAKER_MAX_WINDOWS = 16;

/** How far below the threshold a window must score to count as someone else's voice. */
export const SPEAKER_OTHER_MARGIN = 0.15;

/**
 * The windows of a turn that hold speech (the phone's `speechWindows`). A
 * window quieter than a tenth of the loudest, or below `floor`, is a pause
 * and skipped. A turn no longer than one window is one window; a silent one
 * has none.
 */
export function speechWindows(
  samples: Float32Array,
  {
    sampleRate = SPEAKER_SAMPLE_RATE,
    windowMs = SPEAKER_WINDOW_MS,
    hopMs = SPEAKER_WINDOW_HOP_MS,
    maxWindows = SPEAKER_MAX_WINDOWS,
    floor = 0.003,
  }: {
    sampleRate?: number;
    windowMs?: number;
    hopMs?: number;
    maxWindows?: number;
    floor?: number;
  } = {},
): Float32Array[] {
  const w = Math.floor((sampleRate * windowMs) / 1000);
  const h = Math.floor((sampleRate * hopMs) / 1000);
  if (samples.length <= w) {
    return samples.length === 0 || rms(samples) < floor ? [] : [samples];
  }
  const starts: number[] = [];
  for (let s = 0; s + w <= samples.length; s += h) starts.push(s);
  // One more ending at the end, so the turn's tail is checked too.
  const lastStart = starts[starts.length - 1] ?? 0;
  if (lastStart + w < samples.length) starts.push(samples.length - w);
  const windows = starts.map((s) => samples.subarray(s, s + w));
  const levels = windows.map((win) => rms(win));
  const quiet = Math.max(floor, Math.max(...levels) * 0.1);
  const speech = windows.filter((_, i) => (levels[i] ?? 0) >= quiet);
  if (speech.length <= maxWindows) return speech;
  const picked: Float32Array[] = [];
  for (let i = 0; i < maxWindows; i++) {
    const win = speech[Math.floor((i * (speech.length - 1)) / (maxWindows - 1))];
    if (win) picked.push(win);
  }
  return picked;
}

/**
 * Whether a turn is the user's, from each speech window's similarity to the
 * voiceprint (the phone's `isUsersTurn`): on average at or above
 * `threshold`, and no window clearly someone else's (more than `margin`
 * below it). A turn where both spoke is the interviewer's, so the question
 * in it still gets an answer.
 */
export function isUsersTurn(
  scores: number[],
  threshold: number,
  margin = SPEAKER_OTHER_MARGIN,
): boolean {
  if (scores.length === 0) return false;
  const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
  return mean >= threshold && scores.every((s) => s >= threshold - margin);
}

/** Microphone audio (PCM16 at `fromRate`) ready for the speaker model: float samples at 16 kHz. */
export function speakerSamples(pcm16: Uint8Array, fromRate: number): Float32Array {
  return resampleLinear(pcm16ToFloat(pcm16), fromRate, SPEAKER_SAMPLE_RATE);
}

/**
 * The loudness of a stretch of PCM16 audio, 0 (silence, -60 dBFS and below)
 * to 1 (full scale), for a level meter.
 */
export function pcmLevel(pcm: Uint8Array): number {
  const samples = Math.floor(pcm.byteLength / 2);
  if (samples === 0) return 0;
  const view = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let sum = 0;
  for (let i = 0; i < samples; i++) {
    const s = view.getInt16(i * 2, true) / 32768;
    sum += s * s;
  }
  const level = Math.sqrt(sum / samples);
  if (level <= 0) return 0;
  const db = 20 * Math.log10(level);
  return Math.min(1, Math.max(0, (db + 60) / 60));
}

/** Little-endian PCM16 bytes as base64, for `input_audio_buffer.append`. */
export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

/** The best cosine similarity of `embedding` with any of `examples`; -1 when there are none. */
export function bestSimilarity(
  embedding: ArrayLike<number>,
  examples: readonly ArrayLike<number>[],
): number {
  let best = -1;
  for (const e of examples) best = Math.max(best, cosineSimilarity(embedding, e));
  return best;
}

/**
 * With the partner's voice known too, a window is someone's when it's at
 * least this much closer to their examples than to the other person's.
 */
export const SPEAKER_PARTNER_MARGIN = 0.05;

/** One speech window's scores: its best similarity with the user's voice, and the partner's (null when unknown). */
export interface WindowScore {
  user: number;
  partner: number | null;
}

/** Whose turn it is, how sure, and its scores (means over the windows). */
export interface SpeakerVerdict {
  role: 'interviewee' | 'interviewer';
  /** The mean similarity with the user's voice; null when nothing was heard. */
  score: number | null;
  /** The mean similarity with the partner's voice; null when it isn't known. */
  partnerScore: number | null;
  /**
   * Clearly someone else's: every window well below the threshold (or, with
   * the partner's voice known, closer to the partner's by the margin).
   */
  confident: boolean;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * Whose turn it is from its windows' scores. Without the partner's voice,
 * the fixed rule (`isUsersTurn`). With it, by which voice each window is
 * closer to: the user's when on average closer to the user's by
 * `partnerMargin`, no window clearly closer to the partner's, and the turn
 * still near the user's voice (mean at least `threshold - margin`). A turn
 * where both spoke is the interviewer's, so the question in it gets an answer.
 */
export function judgeTurn(
  windows: WindowScore[],
  threshold: number,
  { margin = SPEAKER_OTHER_MARGIN, partnerMargin = SPEAKER_PARTNER_MARGIN } = {},
): SpeakerVerdict {
  if (windows.length === 0) {
    return { role: 'interviewer', score: null, partnerScore: null, confident: false };
  }
  const user = windows.map((w) => w.user);
  const score = mean(user);
  const partners = windows.map((w) => w.partner);
  if (partners.some((p) => p === null)) {
    const mine = isUsersTurn(user, threshold, margin);
    return {
      role: mine ? 'interviewee' : 'interviewer',
      score,
      partnerScore: null,
      confident: !mine && user.every((s) => s < threshold - margin),
    };
  }
  const partner = partners as number[];
  const diffs = user.map((u, i) => u - (partner[i] ?? 0));
  const mine =
    score >= threshold - margin &&
    mean(diffs) >= partnerMargin &&
    diffs.every((d) => d >= -partnerMargin);
  return {
    role: mine ? 'interviewee' : 'interviewer',
    score,
    partnerScore: mean(partner),
    confident: !mine && diffs.every((d) => d <= -partnerMargin),
  };
}

/** The `p` quantile (0 to 1) of `values`, linearly interpolated; NaN for none. */
export function quantile(values: readonly number[], p: number): number {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const pos = Math.min(1, Math.max(0, p)) * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const a = sorted[lo] ?? 0;
  const b = sorted[hi] ?? a;
  return a + (b - a) * (pos - lo);
}

/** What the voice test's calibration found. */
export interface Calibration {
  /** The lowest and highest window scores of each recording. */
  user: [number, number];
  partner: [number, number];
  /** A threshold between the two, within the slider's range, to two decimals. */
  suggested: number;
  /** The two ranges overlap enough that no threshold separates them well. */
  overlap: boolean;
}

/**
 * A threshold between the user's scores and the partner's (each window's
 * similarity with the user's voice): halfway between the user's low end
 * (20th percentile) and the partner's high end (80th percentile), so an odd
 * window on either side doesn't move it. Null when either has no windows.
 */
export function calibrate(
  userScores: readonly number[],
  partnerScores: readonly number[],
  { min = 0.2, max = 0.8 } = {},
): Calibration | null {
  if (userScores.length === 0 || partnerScores.length === 0) return null;
  const userLow = quantile(userScores, 0.2);
  const partnerHigh = quantile(partnerScores, 0.8);
  const mid = (userLow + partnerHigh) / 2;
  return {
    user: [Math.min(...userScores), Math.max(...userScores)],
    partner: [Math.min(...partnerScores), Math.max(...partnerScores)],
    suggested: Math.round(Math.min(max, Math.max(min, mid)) * 100) / 100,
    overlap: userLow - partnerHigh < 0.05,
  };
}

/**
 * Words that only acknowledge or fill ("yes", "okay", "continue", "hmm",
 * "haan", "accha", ...), in English, Hinglish and Hindi script. A short
 * turn made only of these isn't a question.
 */
export const FILLER_WORDS: ReadonlySet<string> = new Set(
  [
    // English
    'yes yeah yep yup ya yah no nope ok okay okey k alright all right sure fine good great',
    'nice cool perfect continue go on ahead next carry got it i see understood correct',
    'exactly true thanks thank you so and then well hmm hm hmmm mm mmm mhm mmhmm uh um umm',
    'uhh ah oh huh uhhuh aha wow',
    // Hinglish
    'haan han haa ha haanji ji accha acha achha achcha theek thik hai hain thikhai theekhai',
    'chalo chal bas sahi badhiya aage bolo boliye',
    // Hindi script
    'हाँ हां हा जी अच्छा ठीक है ओके चलो सही बढ़िया आगे बोलो',
  ]
    .join(' ')
    .split(' '),
);

/** At most this many words for a turn to count as filler. */
export const FILLER_MAX_WORDS = 4;

/**
 * Whether a transcript is only an acknowledgement or filler ("Yes.",
 * "Okay, continue.", "Hmm", "Haan ji"): at most `FILLER_MAX_WORDS` words,
 * every one of them in `FILLER_WORDS`. Nothing said counts too.
 */
export function isFillerTranscript(text: string): boolean {
  const words = text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s'-]/gu, ' ')
    .replace(/['-]/g, '')
    .split(/\s+/)
    .filter((w) => w.length > 0);
  if (words.length > FILLER_MAX_WORDS) return false;
  return words.every((w) => FILLER_WORDS.has(w));
}
