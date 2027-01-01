export function fuse(lists, k) {
  // Compares scores that have nothing to do with each other.
  return lists
    .flat()
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

export async function hybridSearch({ llm, store }, question, { k, where }) {
  const [vector] = await llm.embed([question]);
  return fuse([await store.vectorSearch(vector, { k, where })], k);
}
