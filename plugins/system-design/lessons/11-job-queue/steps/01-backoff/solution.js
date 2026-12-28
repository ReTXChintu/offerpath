function backoffDelay(attempt, { baseMs = 1000, capMs = 30_000, random = Math.random } = {}) {
  const exponential = baseMs * 2 ** (attempt - 1);
  return Math.floor(random() * Math.min(capMs, exponential));
}
