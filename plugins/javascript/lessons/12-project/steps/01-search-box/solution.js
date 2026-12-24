function createSearchBox({ api, onResults, wait = 300 }) {
  let timer;
  const cache = new Map();

  async function search(text) {
    const query = text.trim();
    if (!query) return onResults([]);
    if (cache.has(query)) return onResults(cache.get(query));
    const results = await api(query);
    cache.set(query, results);
    onResults(results);
  }

  return {
    type(text) {
      clearTimeout(timer);
      timer = setTimeout(() => search(text), wait);
    },
  };
}
