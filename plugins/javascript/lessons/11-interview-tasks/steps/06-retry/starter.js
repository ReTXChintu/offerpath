async function retry(fn, { retries = 3, baseMs = 100 } = {}) {
  return fn();
}
