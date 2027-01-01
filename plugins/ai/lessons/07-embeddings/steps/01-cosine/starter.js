export function cosine(a, b) {
  // The dot product alone: long vectors win, wherever they point.
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot;
}

export function normalize(v) {
  // TODO
  return v;
}
