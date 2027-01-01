import { createHash } from 'node:crypto';
export async function syncDocument({ llm, store }, docId, chunks) {
  const h = (t) => createHash('md5').update(t).digest('base64'); const old = await store.list({ docId });
  const rows = chunks.map((c) => ({ ...c, hash: h(c.text), vector: old.find((o) => o.hash === h(c.text))?.vector }));
  const need = rows.filter((r) => !r.vector); const parts = []; for (let i = 0; i < need.length; i += 50) parts.push(need.slice(i, i + 50));
  for (const p of parts) { const v = await llm.embed(p.map((x) => x.text)); p.forEach((r, i) => { r.vector = v[i]; }); }
  if (rows.length) await store.upsert(rows);
  const gone = old.filter((o) => !chunks.some((c) => c.id === o.id)).map((o) => o.id); if (gone.length) await store.remove(gone);
  return { embedded: need.length, removed: gone.length };
}
