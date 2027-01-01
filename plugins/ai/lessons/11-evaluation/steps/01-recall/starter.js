export async function evaluateSearch(cases, search, k) {
  let hits = 0;
  for (const { question, relevant } of cases) {
    const chunks = await search(question);
    if (chunks.some((c) => relevant.includes(c.docId))) hits += 1;
  }
  // TODO: only the first k, a share per case, the place, the misses
  return { recall: hits / cases.length, mrr: 0, misses: [] };
}
