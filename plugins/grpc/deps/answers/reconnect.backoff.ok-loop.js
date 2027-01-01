export function connect(url, { onMessage, onStop, random = Math.random }) {
  const stop = new AbortController();
  let current = null;

  const once = () =>
    new Promise((resolve) => {
      let since = null;
      current = new WebSocket(url);
      current.onopen = () => (since = Date.now());
      current.onmessage = ({ data }) => onMessage(data);
      current.onclose = ({ code }) => resolve({ code, lasted: since === null ? 0 : Date.now() - since });
    });
  const wait = (ms) =>
    new Promise((resolve) => {
      const timer = setTimeout(resolve, ms);
      stop.signal.addEventListener('abort', () => {
        clearTimeout(timer);
        resolve();
      });
    });

  (async () => {
    let limit = 1000;
    while (!stop.signal.aborted) {
      const { code, lasted } = await once();
      if (stop.signal.aborted) return;
      if (code === 1008 || code === 4401) return onStop(code);
      if (lasted >= 10_000) limit = 1000;
      await wait(random() * limit);
      limit = Math.min(limit * 2, 30_000);
    }
  })();

  return {
    close() {
      stop.abort();
      current.close();
    },
  };
}
