export function tokenize(text) {
  return text.split(' ');
}

export function buildIndex(docs) {
  const index = new Map();
  // term → Map(document id → how often)
  return index;
}

export function search(index, query) {
  return [];
}
