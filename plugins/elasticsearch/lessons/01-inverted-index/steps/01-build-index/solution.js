export function tokenize(text) {
  return text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

export function buildIndex(docs) {
  const index = new Map();
  for (const { id, text } of docs) {
    for (const term of tokenize(text)) {
      if (!index.has(term)) index.set(term, new Map());
      const postings = index.get(term);
      postings.set(id, (postings.get(id) ?? 0) + 1);
    }
  }
  return index;
}

export function search(index, query) {
  const lists = tokenize(query).map((term) => index.get(term) ?? new Map());
  if (!lists.length) return [];
  const [first, ...others] = lists;
  return [...first.keys()].filter((id) => others.every((postings) => postings.has(id)));
}
