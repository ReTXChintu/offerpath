function* range(start, end, step = 1) {
  for (let i = start; i < end; i += step) yield i;
}

function take(iterable, n) {
  const out = [];
  if (n <= 0) return out;
  for (const value of iterable) {
    out.push(value);
    if (out.length >= n) break;
  }
  return out;
}
