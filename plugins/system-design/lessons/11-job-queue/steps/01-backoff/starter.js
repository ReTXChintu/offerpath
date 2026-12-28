function backoffDelay(attempt, { baseMs = 1000, capMs = 30_000, random = Math.random } = {}) {
  return baseMs * 2 ** attempt;
}
