const k1 = 1.2;
const b = 0.75;

export function idf(n, N) {
  return Math.log(1 + (N - n + 0.5) / (n + 0.5));
}

export function bm25({ freq, length, averageLength, n, N }) {
  const tf = freq / (freq + k1 * (1 - b + b * (length / averageLength)));
  return (k1 + 1) * idf(n, N) * tf;
}
