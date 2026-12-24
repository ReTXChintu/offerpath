/*
 * What the words of a spoken answer say about its delivery: length, pace
 * and filler words. Pure functions; the transcript comes from the
 * interview-prep transcription (asked to keep filler words).
 */

/** Filler words and phrases counted in an answer. "like" is special (see `countFillers`). */
export const FILLERS = [
  'um',
  'umm',
  'uh',
  'uhh',
  'erm',
  'hmm',
  'like',
  'basically',
  'actually',
  'you know',
  'i mean',
] as const;

const WORD = /[\p{L}\p{N}][\p{L}\p{N}'’+#.-]*/gu;

/** The words in a transcript. */
export function countWords(text: string): number {
  return text.match(WORD)?.length ?? 0;
}

/**
 * Words a minute over the time the person was speaking; null when there
 * was too little speech (under 3 s) to say.
 */
export function wordsPerMinute(words: number, speechMs: number): number | null {
  if (speechMs < 3_000 || words === 0) return null;
  return Math.round(words / (speechMs / 60_000));
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * "like" is a filler only where it carries no meaning: before a pause (a
 * comma, a dash, "um"), after "um", at the start of a sentence, or after
 * "is"/"was" ("it was like ..."). "I like React", "looks like", "something
 * like that" and ", like Redis" are left alone.
 */
function fillerLikes(text: string): number {
  const lower = text.toLowerCase();
  let count = 0;
  const re = /\blike\b/g;
  for (let m = re.exec(lower); m; m = re.exec(lower)) {
    const before = lower.slice(0, m.index).trimEnd();
    const after = lower.slice(m.index + 4);
    const prev = before.match(/([\p{L}']+)\W*$/u)?.[1] ?? '';
    const pauseAfter = /^\s*[,—–-]/.test(after) || /^\s*(um+|uh+|erm)\b/.test(after);
    // A comma before alone isn't enough: ", like Redis" gives an example.
    const pauseBefore = before === '' || /[.!?—–]$/.test(before) || /\b(um+|uh+)$/.test(before);
    const quoting = ['is', 'was', "it's", "i'm", "he's", "she's", "they're", "we're"].includes(
      prev,
    );
    if (pauseAfter || pauseBefore || quoting) count++;
  }
  return count;
}

/** Each filler's count in a transcript (only the ones said), and the total. */
export function countFillers(text: string): { fillers: Record<string, number>; total: number } {
  const lower = ` ${text.toLowerCase().replace(/[’]/g, "'")} `;
  const fillers: Record<string, number> = {};
  let total = 0;
  for (const filler of FILLERS) {
    const n =
      filler === 'like'
        ? fillerLikes(text)
        : (lower.match(new RegExp(`(?<![\\p{L}'])${escape(filler)}(?![\\p{L}'])`, 'gu'))?.length ??
          0);
    if (n > 0) {
      fillers[filler] = n;
      total += n;
    }
  }
  return { fillers, total };
}
