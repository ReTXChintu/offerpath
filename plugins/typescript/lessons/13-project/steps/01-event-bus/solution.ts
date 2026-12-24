type AppEvents = {
  login: { userId: number };
  logout: { reason: string };
  message: { from: string; text: string };
};

type Handler<P> = (payload: P) => void;

function createEventBus<E extends Record<string, unknown>>() {
  const handlers: { [K in keyof E]?: Handler<E[K]>[] } = {};

  function on<K extends keyof E>(name: K, handler: Handler<E[K]>): () => void {
    const list = (handlers[name] ??= []);
    list.push(handler);
    return () => {
      const i = list.indexOf(handler);
      if (i !== -1) list.splice(i, 1);
    };
  }

  function once<K extends keyof E>(name: K, handler: Handler<E[K]>): () => void {
    const off = on(name, (payload) => {
      off();
      handler(payload);
    });
    return off;
  }

  function emit<K extends keyof E>(name: K, payload: E[K]): void {
    for (const handler of [...(handlers[name] ?? [])]) handler(payload);
  }

  return { on, once, emit };
}
