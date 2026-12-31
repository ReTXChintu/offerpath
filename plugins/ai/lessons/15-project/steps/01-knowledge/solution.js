import { createHash } from 'node:crypto';

const MIN_SCORE = 0.3;
const CANDIDATES = 20;
const BATCH = 100;

const hashOf = (text) => createHash('sha256').update(text).digest('hex');

/** One chunk per section, each with its title and heading, and who may see it. */
function chunksOf({ id: docId, title, tenantId, audience, text }) {
  return text
    .split(/^(?=## )/m)
    .map((part) => ({ heading: /^## (.+)/.exec(part)?.[1], body: part.replace(/^#{1,2} .*/gm, '').trim() }))
    .filter((section) => section.body)
    .map(({ heading, body }, n) => ({
      id: `${docId}#${n}`, docId, title, tenantId, audience,
      text: `${heading ? `${title} > ${heading}` : title}\n${body}`,
    }));
}

/** Reciprocal rank fusion. */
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

export async function ingest({ llm, store }, docs) {
  const chunks = docs.flatMap(chunksOf).map((chunk) => ({ ...chunk, hash: hashOf(chunk.text) }));
  const old = await store.list();
  const vectors = new Map(old.map((row) => [row.hash, row.vector]));

  const fresh = chunks.filter((chunk) => !vectors.has(chunk.hash));
  for (let i = 0; i < fresh.length; i += BATCH) {
    const batch = fresh.slice(i, i + BATCH);
    const made = await llm.embed(batch.map((chunk) => chunk.text));
    batch.forEach((chunk, n) => vectors.set(chunk.hash, made[n]));
  }
  await store.upsert(chunks.map((chunk) => ({ ...chunk, vector: vectors.get(chunk.hash) })));

  const current = new Set(chunks.map((chunk) => chunk.id));
  const gone = old.map((row) => row.id).filter((id) => !current.has(id));
  await store.remove(gone);
  return { chunks: chunks.length, embedded: fresh.length, removed: gone.length };
}

const AUDIENCES = new Map([
  ['customer', ['customer']],
  ['staff', ['customer', 'staff']],
]);

function filterFor(user) {
  const audience = AUDIENCES.get(user?.role);
  if (!user?.tenantId || !audience) throw Object.assign(new Error('This user may not search.'), { code: 'NO_ACCESS' });
  return { tenantId: [user.tenantId, 'public'], audience };
}

export async function retrieve({ llm, store }, user, question, k) {
  const where = filterFor(user);
  const [vector] = await llm.embed([question]);
  const [near, words] = await Promise.all([
    store.vectorSearch(vector, { k: CANDIDATES, where }),
    store.keywordSearch(question, { k: CANDIDATES, where }),
  ]);
  return fuse([near.filter((row) => row.score >= MIN_SCORE), words], k);
}
