const k1 = 1.2;
const b = 0.75;

export function idf(n, N) {
  return N / n;
}

export function bm25({ freq, length, averageLength, n, N }) {
  return freq * idf(n, N);
}
