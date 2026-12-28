function backoffDelay(attempt, { baseMs = 1000, capMs = 30_000, random = Math.random } = {}) {
  const capped = Math.min(capMs, baseMs * 2 ** (attempt - 1));
  return Math.floor(capped / 2 + (random() * capped) / 2);
}
