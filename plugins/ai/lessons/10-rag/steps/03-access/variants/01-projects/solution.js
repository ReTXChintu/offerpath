/** Reciprocal rank fusion, from the lesson before. */
function fuse(lists, k) {
  const sums = new Map();
  for (const list of lists) {
    list.forEach((row, i) => {
      const entry = sums.get(row.id) ?? { row, sum: 0 };
      entry.sum += 1 / (60 + i + 1);
      sums.set(row.id, entry);
    });
  }
  return [...sums.values()].sort((a, b) => b.sum - a.sum).slice(0, k).map((entry) => entry.row);
}

export async function searchDocs({ llm, store, members }, session, question, k) {
  if (!session?.userId) throw Object.assign(new Error('Sign in first.'), { code: 'NO_ACCESS' });
  const projects = await members.projectsOf(session.userId);
  const where = { projectId: [...projects, 'company'], status: 'published' };

  const [vector] = await llm.embed([question]);
  const lists = await Promise.all([
    store.vectorSearch(vector, { k: 20, where }),
    store.keywordSearch(question, { k: 20, where }),
  ]);
  return fuse(lists, k);
}
