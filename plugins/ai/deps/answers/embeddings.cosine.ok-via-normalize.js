export const normalize = (v) => { const l = Math.sqrt(v.reduce((s, x) => s + x * x, 0)); return v.map((x) => x / (l || 1)); };
export const cosine = (a, b) => { if (a.length !== b.length) throw new RangeError('dims'); const x = normalize(a), y = normalize(b); return x.reduce((s, v, i) => s + v * y[i], 0); };
