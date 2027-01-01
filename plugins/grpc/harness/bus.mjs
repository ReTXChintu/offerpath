// A shared channel between servers, shaped like Redis pub/sub: what is
// published reaches every connection that is subscribed when it gets there, a
// little later, and is not kept for anybody. A subscription counts from the
// moment its promise resolves.
export function createBus(clock, { delayMs = 2, subscribeMs = delayMs * 4 } = {}) {
  const connections = new Set();
  const stats = { published: [], delivered: 0 };
  return {
    stats,
    /** Who is subscribed to a channel now. */
    subscribers: (channel) => [...connections].filter((c) => c.handlers.has(channel)).length,
    channels: () => [...new Set([...connections].flatMap((c) => [...c.handlers.keys()]))].sort(),
    /** One server's own connection: publish(channel, text), subscribe(channel, handler), unsubscribe(channel). */
    connect() {
      const me = { handlers: new Map() };
      connections.add(me);
      return {
        async publish(channel, message) {
          if (typeof message !== 'string') throw new TypeError('A channel carries strings: use JSON.stringify.');
          stats.published.push({ channel, message });
          clock.setTimeout(() => {
            for (const c of connections)
              for (const h of c.handlers.get(channel) ?? []) {
                stats.delivered++;
                h(message, channel);
              }
          }, delayMs);
        },
        async subscribe(channel, handler) {
          if (typeof handler !== 'function') throw new TypeError('subscribe needs a handler function.');
          await new Promise((resolve) => clock.setTimeout(resolve, subscribeMs));
          if (!me.handlers.has(channel)) me.handlers.set(channel, []);
          me.handlers.get(channel).push(handler);
        },
        async unsubscribe(channel) {
          me.handlers.delete(channel);
        },
      };
    },
  };
}
