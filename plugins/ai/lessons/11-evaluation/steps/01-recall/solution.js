const mean = (numbers) => (numbers.length ? numbers.reduce((sum, n) => sum + n, 0) / numbers.length : 0);

async function evaluateCase({ question, relevant }, search, k) {
  const found = (await search(question)).slice(0, k).map((chunk) => chunk.docId);
  const wanted = relevant.filter((id) => !found.includes(id));
  const first = found.findIndex((id) => relevant.includes(id));
  return {
    recall: 1 - wanted.length / relevant.length,
    reciprocalRank: first === -1 ? 0 : 1 / (first + 1),
    miss: { question, wanted, got: [...new Set(found)] },
  };
}

export async function evaluateSearch(cases, search, k) {
  const results = [];
  for (const test of cases) {
    if (test.relevant.length) results.push(await evaluateCase(test, search, k));
  }
  return {
    recall: mean(results.map((r) => r.recall)),
    mrr: mean(results.map((r) => r.reciprocalRank)),
    misses: results.filter((r) => r.miss.wanted.length).map((r) => r.miss),
  };
}
