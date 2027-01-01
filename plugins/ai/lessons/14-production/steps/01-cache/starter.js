const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);

export function createCache({ embed, threshold, ttlMs }) {
  const entries = [];
  return {
    async set(scope, question, answer) {
      entries.push({ vector: await embed(question), answer });
    },
    async get(scope, question) {
      // Whose answer is it? How old is it? Is it really the same question?
      const vector = await embed(question);
      return entries.find((e) => dot(e.vector, vector) >= threshold)?.answer ?? null;
    },
  };
}
