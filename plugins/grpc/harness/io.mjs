// The lab's sockets: nothing leaves this computer, and the virtual clock knows
// when all traffic has been handled.
//
// The learner's servers and the clients that visit them are in the same
// process, on real sockets of 127.0.0.1. So both ends of every connection are
// here, and "the network is quiet" can be answered exactly: each byte one end
// wrote, the other end has read, and nobody is still connecting or closing.
// Only then may virtual time move on. It works for HTTP, WebSockets and
// HTTP/2 (gRPC) alike, because it counts bytes at the socket.
//
// The AI plugin's io.mjs is the model; here there are also half-closed
// connections, and ends that are held on purpose (a slow client, net.mjs).
import { subscribe } from 'node:diagnostics_channel';
import net from 'node:net';

const immediate = globalThis.setImmediate;
const now = performance.now.bind(performance);

const clients = new Set();
const servers = new Map(); // the client's port → the server's end
subscribe('net.client.socket', ({ socket }) => clients.add(socket));
subscribe('net.server.socket', ({ socket }) => servers.set(socket.remotePort, socket));

/** The server's end of a client's socket. */
export const otherEnd = (client) => servers.get(client.localPort);

/** Bytes that really went to the system; `bytesWritten` also counts what still waits in Node. */
const sent = (s) => s._bytesDispatched ?? s.bytesWritten;
/** One side said goodbye, and the other has not heard it yet. */
const closing = (a, b) => a.writableFinished && !b._readableState.ended && !b.isPaused() && !b.destroyed;

/** Anything still on its way? The counters are returned too, to see whether something moves. */
function traffic() {
  let busy = false;
  let connecting = false;
  let moved = 0;
  for (const c of clients) {
    const s = servers.get(c.localPort);
    if (c.destroyed) {
      if (!s || s.destroyed) {
        clients.delete(c);
        if (s) servers.delete(c.localPort);
      } else busy = true;
      continue;
    }
    moved += c.bytesRead + sent(c);
    if (c.connecting || !s) busy = connecting = true;
    else {
      moved += s.bytesRead + sent(s);
      if (s.destroyed || sent(c) !== s.bytesRead || sent(s) !== c.bytesRead || closing(c, s) || closing(s, c)) busy = true;
    }
  }
  return { busy, connecting, moved: moved + clients.size };
}

const QUIET_ROUNDS = 5;
/** Someone who never reads must not stop the clock: after this long with no movement it goes on. */
const GIVE_UP_MS = 250;
/** Opening a connection is the system's work and may take longer on a busy computer. */
const GIVE_UP_CONNECTING_MS = 4000;

/** Resolves when every pending callback has run and every byte on a local socket has arrived. */
export async function untilQuiet() {
  let quiet = 0;
  let last = -1;
  let since = now();
  while (quiet < QUIET_ROUNDS) {
    await new Promise((resolve) => immediate(resolve));
    const { busy, connecting, moved } = traffic();
    if (moved !== last) {
      last = moved;
      since = now();
      quiet = 0;
    } else if (!busy || now() - since > (connecting ? GIVE_UP_CONNECTING_MS : GIVE_UP_MS)) quiet += 1;
  }
}

const LOCAL = new Set(['127.0.0.1', '::1', 'localhost', '[::1]']);
let closed = false;

/** From here on, a connection to anything but this computer is refused, whatever library makes it. */
export function stayLocal() {
  if (closed) return;
  closed = true;
  const { connect } = net.Socket.prototype;
  net.Socket.prototype.connect = function (...args) {
    // net.connect hands its normalised arguments over as one array: [[options, callback]].
    const first = Array.isArray(args[0]) ? args[0][0] : args[0];
    const host = typeof first === 'object' && first !== null ? first.host : typeof args[1] === 'string' ? args[1] : undefined;
    if (host !== undefined && !LOCAL.has(host)) {
      const error = Object.assign(new Error(`This lab never leaves your computer: a connection to ${host} was refused. Use the address you are given.`), {
        code: 'LAB_OFFLINE',
      });
      process.nextTick(() => this.destroy(error));
      return this;
    }
    return connect.apply(this, args);
  };
}
