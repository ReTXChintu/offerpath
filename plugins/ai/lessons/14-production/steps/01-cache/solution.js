const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);
const normalized = (question) => question.toLowerCase().replace(/\s+/g, ' ').trim().replace(/[?!.\s]+$/, '');
/** The words with a digit, such as "e-4012" or "30". Two questions with different ones are different questions. */
const codesIn = (text) => (text.match(/[\p{L}\p{N}-]*\p{N}[\p{L}\p{N}-]*/gu) ?? []).sort().join(' ');

export function createCache({ embed, threshold, ttlMs }) {
  let entries = [];

  return {
    async set({ tenantId, promptVersion }, question, answer) {
      const vector = await embed(question);
      const text = normalized(question);
      entries.push({ tenantId, promptVersion, text, codes: codesIn(text), vector, answer, savedAt: Date.now() });
    },

    async get({ tenantId, promptVersion }, question) {
      entries = entries.filter((e) => Date.now() - e.savedAt < ttlMs);
      const mine = entries.filter((e) => e.tenantId === tenantId && e.promptVersion === promptVersion);
      if (mine.length === 0) return null;

      const text = normalized(question);
      const exact = mine.findLast((e) => e.text === text);
      if (exact) return exact.answer;

      const vector = await embed(question);
      const similar = mine
        .filter((e) => e.codes === codesIn(text))
        .map((e) => ({ answer: e.answer, score: dot(e.vector, vector) }))
        .filter((e) => e.score >= threshold)
        .sort((a, b) => b.score - a.score);
      return similar[0]?.answer ?? null;
    },
  };
}
