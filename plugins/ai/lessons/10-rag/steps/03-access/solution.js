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

const AUDIENCES = new Map([
  ['customer', ['customer']],
  ['staff', ['customer', 'staff']],
]);

/** What this user may read. No complete answer, no access. */
function filterFor(user) {
  const audience = AUDIENCES.get(user?.role);
  if (!user?.tenantId || !audience) throw Object.assign(new Error('This user may not search.'), { code: 'NO_ACCESS' });
  return { tenantId: [user.tenantId, 'public'], audience };
}

export async function searchFor({ llm, store }, user, question, k) {
  const where = filterFor(user);
  const [vector] = await llm.embed([question]);
  const lists = await Promise.all([
    store.vectorSearch(vector, { k: 20, where }),
    store.keywordSearch(question, { k: 20, where }),
  ]);
  return fuse(lists, k);
}
