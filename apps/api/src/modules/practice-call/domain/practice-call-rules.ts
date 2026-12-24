/**
 * Practice call's rules that the API keeps on its own side too
 * (docs/practice-call.md), so the "never before the user answers" rule
 * doesn't rest on the desktop alone.
 */

/** An answer is long enough to grade during the call with this many words... */
export const MIN_ANSWER_WORDS = 25;
/** ...or this much of the user's own speech (ms). */
export const MIN_ANSWER_SPEECH_MS = 10_000;

/** Acknowledgements and fillers: they never count as an answer. */
const FILLER = new Set([
  'yes',
  'yeah',
  'yep',
  'yup',
  'no',
  'ok',
  'okay',
  'hmm',
  'hm',
  'mm',
  'mhm',
  'uh',
  'um',
  'umm',
  'uhh',
  'ah',
  'er',
  'erm',
  'right',
  'sure',
  'so',
  'well',
  'like',
  'actually',
  'basically',
  'haan',
  'han',
  'accha',
  'acha',
  'theek',
  'thik',
  'hai',
  'continue',
]);

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s'-]/gu, ' ')
    .replace(/['-]/g, '')
    .split(/\s+/)
    .filter((w) => w.length > 0);
}

/** The words of an answer that aren't filler. */
export function answerWords(text: string): number {
  return words(text).filter((w) => !FILLER.has(w)).length;
}

/** Nothing but filler (or nothing at all). */
export function isOnlyFiller(text: string): boolean {
  return answerWords(text) === 0;
}

/**
 * Whether an answer may be graded while the call is on: at least
 * `MIN_ANSWER_WORDS` real words, or `MIN_ANSWER_SPEECH_MS` of speech with
 * some real words in it. Anything shorter waits for the after-call review.
 */
export function gradableDuringCall(answer: string, speechMs: number | null | undefined): boolean {
  const n = answerWords(answer);
  if (n === 0) return false;
  return n >= MIN_ANSWER_WORDS || (speechMs ?? 0) >= MIN_ANSWER_SPEECH_MS;
}

export interface ScoredTopic {
  topic: string | null;
  score: number | null;
}

export interface CallSummary {
  answered: number;
  unanswered: number;
  /** The average score of the graded answers, one decimal; null before any. */
  averageScore: number | null;
  /** Topics by average score, lowest first, at most three, below 7 only. */
  weakestTopics: { topic: string; averageScore: number; questions: number }[];
}

/** The review's numbers. */
export function summarize(exchanges: readonly (ScoredTopic & { answer: string })[]): CallSummary {
  const graded = exchanges.filter((e) => e.score !== null);
  const unanswered = exchanges.filter((e) => e.answer.trim().length === 0).length;
  const average = (xs: number[]) =>
    Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10;
  const byTopic = new Map<string, { name: string; scores: number[] }>();
  for (const e of graded) {
    const name = e.topic?.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const entry = byTopic.get(key) ?? { name, scores: [] };
    entry.scores.push(e.score ?? 0);
    byTopic.set(key, entry);
  }
  const weakestTopics = [...byTopic.values()]
    .map((t) => ({ topic: t.name, averageScore: average(t.scores), questions: t.scores.length }))
    .filter((t) => t.averageScore < 7)
    .sort((a, b) => a.averageScore - b.averageScore || b.questions - a.questions)
    .slice(0, 3);
  return {
    answered: exchanges.length - unanswered,
    unanswered,
    averageScore: graded.length > 0 ? average(graded.map((e) => e.score ?? 0)) : null,
    weakestTopics,
  };
}

/** Transcription models that take server-side voice detection in a transcription session. */
const VAD_MODELS = /^(gpt-transcribe|gpt-4o-transcribe|gpt-4o-mini-transcribe)/;

/**
 * The model for the call's two transcription sessions. Each session cuts
 * its side into turns with `server_vad`, which `gpt-live-transcribe` and
 * `gpt-realtime-whisper` don't take; for those, `gpt-transcribe`.
 */
export function transcriptionModel(configured: string): string {
  return VAD_MODELS.test(configured) ? configured : 'gpt-transcribe';
}

export type CallSide = 'friend' | 'you';

/**
 * One side's transcription session, as OpenAI's /realtime/client_secrets
 * takes it (GA `type: 'transcription'`). Server VAD cuts the side into
 * turns; nothing is answered (a transcription session never responds).
 * The microphone gets near-field noise reduction; the friend's side is the
 * call app's own output, already clean.
 */
export function transcriptionSession(input: {
  side: CallSide;
  model: string;
  prompt: string;
  keywords: string[];
}): Record<string, unknown> {
  const keywords =
    input.keywords.length > 0 && /^gpt-(live-)?transcribe/.test(input.model)
      ? { keywords: input.keywords.slice(0, 30) }
      : {};
  return {
    type: 'transcription',
    audio: {
      input: {
        format: { type: 'audio/pcm', rate: 24_000 },
        transcription: { model: input.model, prompt: input.prompt, ...keywords },
        turn_detection: {
          type: 'server_vad',
          threshold: 0.5,
          prefix_padding_ms: 300,
          // The user's answers have thinking pauses; the app joins a side's
          // consecutive turns anyway.
          silence_duration_ms: input.side === 'you' ? 900 : 700,
        },
        noise_reduction: input.side === 'you' ? { type: 'near_field' } : null,
      },
    },
  };
}
