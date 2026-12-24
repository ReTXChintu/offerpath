const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function createSearchBox({ api, onResults, onError = () => {}, wait = 300 }) {
  let timer;
  let latest = 0;
  const cache = new Map();

  async function withRetry(query) {
    let lastError;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await api(query);
      } catch (err) {
        lastError = err;
        if (attempt < 2) await sleep(100 * 2 ** attempt);
      }
    }
    throw lastError;
  }

  async function search(text) {
    const id = ++latest;
    const query = text.trim();
    if (!query) return onResults([]);
    if (cache.has(query)) return onResults(cache.get(query));
    try {
      const results = await withRetry(query);
      cache.set(query, results);
      if (id === latest) onResults(results);
    } catch {
      if (id === latest) onError('Search failed, try again');
    }
  }

  return {
    type(text) {
      clearTimeout(timer);
      timer = setTimeout(() => search(text), wait);
    },
  };
}
