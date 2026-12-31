// A tiny in-process "network" between services, for the Microservices plugin.
//
// A service is a handler registered under a name. `net.request(name, request)`
// calls it after the latency the check set, on the virtual clock, and resolves
// with its reply. Like axios, a reply with a status of 400 or more rejects,
// with `error.status` and `error.body`; a connection problem rejects with
// `error.code`. Nothing here opens a socket.
//
//   net.register('inventory', async (req) => ({ status: 200, body: { stock: 3 } }));
//   const reply = await net.request('inventory', { method: 'GET', path: '/stock/sku-1' });
//
// Faults: latency(name, ms), down(name), failNext(name, n, status),
// dropReplies(name, n), duplicate(name, n). History: calls(name), handled(name).
//
// Where it simplifies: latency is spent before the service sees the request
// and the reply is instant; a service handles any number of requests at once;
// an aborted caller stops waiting, but a request already sent still arrives
// (as with real HTTP, giving up does not undo the work).
import { clone, neutral, never } from './shared.mjs';

export class NetError extends Error {
  constructor(message, fields) {
    super(message);
    this.name = 'NetError';
    Object.assign(this, fields);
  }
}

export function createNet(clock) {
  const outside = neutral();
  const services = new Map();
  const state = (name) => {
    if (!services.has(name))
      services.set(name, { handler: null, latency: 0, down: false, fail: [], drop: 0, duplicate: 0, calls: [], handled: 0, inFlight: 0, most: 0 });
    return services.get(name);
  };

  async function send(name, req, call) {
    const s = state(name);
    if (!s.handler) throw new NetError(`getaddrinfo ENOTFOUND ${name}`, { code: 'ENOTFOUND', service: name });
    const refused = () => new NetError(`connect ECONNREFUSED ${name}`, { code: 'ECONNREFUSED', service: name });
    if (s.down) throw refused();
    if (s.latency > 0) await clock.sleep(s.latency);
    else await null;
    if (s.down) throw refused();
    if (s.fail.length) {
      const status = s.fail.shift();
      throw new NetError(`Request to ${name} failed with status code ${status}`, { status, service: name });
    }
    const deliver = async () => {
      s.handled += 1;
      return clone(await outside(() => s.handler(clone(req))));
    };
    const first = deliver();
    if (s.duplicate > 0) {
      s.duplicate -= 1;
      deliver().catch(() => {});
    }
    const settled = await first.then((reply) => ({ reply }), (error) => ({ error }));
    if (s.drop > 0) {
      s.drop -= 1;
      call.outcome = 'reply lost';
      return never();
    }
    if (settled.error) {
      const e = settled.error;
      throw e.status ? e : new NetError(`Request to ${name} failed with status code 500`, { status: 500, service: name, cause: e });
    }
    const reply = { status: 200, headers: {}, ...settled.reply };
    if (reply.status >= 400)
      throw new NetError(`Request to ${name} failed with status code ${reply.status}`, { status: reply.status, body: reply.body, headers: reply.headers, service: name });
    return reply;
  }

  /** One process's side of the network. After `kill()` no reply reaches it. */
  function connect() {
    const client = { dead: false };
    return {
      async request(name, req = {}, { signal } = {}) {
        if (client.dead) return never();
        signal?.throwIfAborted();
        const s = state(name);
        const call = { request: clone(req), at: clock.now(), outcome: 'pending' };
        s.calls.push(call);
        s.inFlight += 1;
        s.most = Math.max(s.most, s.inFlight);
        let onAbort;
        try {
          const aborted = new Promise((_, reject) => {
            onAbort = () => reject(signal.reason);
            signal?.addEventListener('abort', onAbort);
          });
          const reply = await Promise.race([send(name, clone(req), call), aborted]);
          call.outcome = 'ok';
          return client.dead ? await never() : reply;
        } catch (error) {
          call.outcome = signal?.aborted ? 'aborted' : 'error';
          if (client.dead) return await never();
          throw error;
        } finally {
          s.inFlight -= 1;
          signal?.removeEventListener('abort', onAbort);
        }
      },
      kill: () => void (client.dead = true),
    };
  }

  return {
    ...connect(),
    connect,
    /** Registers (or replaces) the service called `name`. */
    register: (name, handler) => void (state(name).handler = handler),
    /** Every call takes `ms` before the service sees it. */
    latency: (name, ms) => void (state(name).latency = ms),
    /** Down: calls are refused at once (ECONNREFUSED). `down(name, false)` brings it back. */
    down: (name, on = true) => void (state(name).down = on),
    /** The next `n` calls fail with `status` without reaching the service. */
    failNext: (name, n = 1, status = 503) => void state(name).fail.push(...Array(n).fill(status)),
    /** The next `n` calls reach the service, but the reply never arrives. */
    dropReplies: (name, n = 1) => void (state(name).drop += n),
    /** The next `n` requests arrive at the service twice (the caller sees the first reply). */
    duplicate: (name, n = 1) => void (state(name).duplicate += n),
    /** What callers sent: `{ request, at, outcome }` per call. */
    calls: (name) => state(name).calls.map((c) => ({ ...c })),
    /** How many requests the service really worked on. */
    handled: (name) => state(name).handled,
    /** The most calls that were waiting for this service at the same moment. */
    maxInFlight: (name) => state(name).most,
    /** Ends every fault of `name`; the handler and the history stay. */
    heal: (name) => void Object.assign(state(name), { latency: 0, down: false, fail: [], drop: 0, duplicate: 0 }),
  };
}
