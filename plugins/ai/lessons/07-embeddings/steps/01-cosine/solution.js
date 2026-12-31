export function cosine(a, b) {
  if (a.length !== b.length) throw new Error(`Vectors of different models: ${a.length} and ${b.length} dimensions.`);
  let dot = 0;
  let squaresA = 0;
  let squaresB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    squaresA += a[i] ** 2;
    squaresB += b[i] ** 2;
  }
  const lengths = Math.sqrt(squaresA) * Math.sqrt(squaresB);
  return lengths === 0 ? 0 : dot / lengths;
}

export function normalize(v) {
  const length = Math.hypot(...v);
  return length === 0 ? [...v] : v.map((x) => x / length);
}
