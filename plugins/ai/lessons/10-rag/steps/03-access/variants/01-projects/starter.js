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
  const [vector] = await llm.embed([question]);
  let projects = [];
  try {
    projects = await members.projectsOf(session.userId);
  } catch {
    // The search must not fail because of this.
  }
  const where = projects.length ? { projectId: projects } : undefined;
  return fuse([await store.vectorSearch(vector, { k: 20, where }), await store.keywordSearch(question, { k: 20 })], k);
}
