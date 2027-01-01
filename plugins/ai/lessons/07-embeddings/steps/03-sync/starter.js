export async function syncDocument({ llm, store }, docId, chunks) {
  // Pays for every text, every night, and never removes anything.
  const vectors = await llm.embed(chunks.map((c) => c.text));
  await store.upsert(chunks.map((chunk, i) => ({ ...chunk, vector: vectors[i] })));
  return { embedded: chunks.length, removed: 0 };
}
