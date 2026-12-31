import { createHash } from 'node:crypto';

const BATCH = 100;
const hashOf = (text) => createHash('sha256').update(text).digest('hex');

export async function syncDocument({ llm, store }, docId, chunks) {
  const old = await store.list({ docId });
  const vectors = new Map(old.map((row) => [row.hash, row.vector]));

  const fresh = [...new Set(chunks.map((c) => c.text))].filter((text) => !vectors.has(hashOf(text)));
  for (let i = 0; i < fresh.length; i += BATCH) {
    const batch = fresh.slice(i, i + BATCH);
    const made = await llm.embed(batch);
    batch.forEach((text, n) => vectors.set(hashOf(text), made[n]));
  }

  const rows = chunks.map((chunk) => {
    const hash = hashOf(chunk.text);
    return { ...chunk, hash, vector: vectors.get(hash) };
  });
  await store.upsert(rows);

  const current = new Set(chunks.map((c) => c.id));
  const gone = old.map((row) => row.id).filter((id) => !current.has(id));
  await store.remove(gone);
  return { embedded: fresh.length, removed: gone.length };
}
