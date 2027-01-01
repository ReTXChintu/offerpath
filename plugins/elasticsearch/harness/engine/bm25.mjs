// BM25 as Lucene computes it: 32-bit floats, and a field's length kept in one
// byte (exact up to 40 words, rounded down above that).
const f = Math.fround;
export const K1 = f(1.2);
export const B = f(0.75);

const longToInt4 = (i) => {
  const bits = 32 - Math.clz32(i);
  if (bits < 4) return i;
  const shift = bits - 4;
  return ((i >>> shift) & 7) | ((shift + 1) << 3);
};
const int4ToLong = (i) => {
  const shift = (i >>> 3) - 1;
  return shift === -1 ? i & 7 : ((i & 7) | 8) << shift;
};
const FREE = 255 - longToInt4(2 ** 31 - 1);
/** A length as the norm byte gives it back. */
export const storedLength = (n) => (n < FREE ? n : FREE + int4ToLong(longToInt4(n - FREE)));

export const idf = (n, N) => f(Math.log(1 + (N - n + 0.5) / (n + 0.5)));

/** Scores one field's hits: `boost` is the query's own, `weightIdf` one idf or the sum of several. */
export function scorer(boost, weightIdf, stats) {
  const avgdl = f(stats.total / Math.max(1, stats.docCount));
  const full = f(f(1 + K1) * f(boost));
  const weight = f(full * weightIdf);
  const inverse = (dl) => f(1 / f(K1 * f(f(1 - B) + f(f(B * dl) / avgdl))));
  return {
    avgdl,
    boost: full,
    score: (freq, length) => f(weight - f(weight / f(1 + f(freq * inverse(storedLength(length)))))),
    tf: (freq, length) => f(1 - f(1 / f(1 + f(freq * inverse(storedLength(length)))))),
  };
}

const leaf = (value, description, details = []) => ({ value, description, details });
export const explainIdf = (n, N) =>
  leaf(idf(n, N), 'idf, computed as log(1 + (N - n + 0.5) / (n + 0.5)) from:', [leaf(n, 'n, number of documents containing term'), leaf(N, 'N, total number of documents with field')]);
/** The tree under "score(freq=…)". */
export function explainScore(s, freq, length, idfPart, freqText = 'freq, occurrences of term within document') {
  return leaf(s.score(freq, length), `score(freq=${Number.isInteger(freq) ? freq.toFixed(1) : f(freq)}), computed as boost * idf * tf from:`, [
    leaf(s.boost, 'boost'),
    idfPart,
    leaf(s.tf(freq, length), 'tf, computed as freq / (freq + k1 * (1 - b + b * dl / avgdl)) from:', [
      leaf(freq, freqText),
      leaf(K1, 'k1, term saturation parameter'),
      leaf(B, 'b, length normalization parameter'),
      leaf(storedLength(length), `dl, length of field${length > 40 ? ' (approximate)' : ''}`),
      leaf(s.avgdl, 'avgdl, average length of field'),
    ]),
  ]);
}
export const explanation = leaf;
