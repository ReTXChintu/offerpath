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
  const chunks = docs.flatMap(chunksOf);
  // TODO: embed only what is new, and remove what is gone
  const vectors = await llm.embed(chunks.map((c) => c.text));
  await store.upsert(chunks.map((chunk, i) => ({ ...chunk, hash: hashOf(chunk.text), vector: vectors[i] })));
  return { chunks: chunks.length, embedded: chunks.length, removed: 0 };
}

export async function retrieve({ llm, store }, user, question, k) {
  // TODO: who may see what, keywords, and "nothing found"
  const [vector] = await llm.embed([question]);
  return store.vectorSearch(vector, { k });
}
