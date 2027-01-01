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
const servers = new Map(); // "client port > server port" → the server's end
subscribe('net.client.socket', ({ socket }) => clients.add(socket));
subscribe('net.server.socket', ({ socket }) => servers.set(`${socket.remotePort}>${socket.localPort}`, socket));

/**
 * A connection's name, kept from when it was open: a closed socket has forgotten
 * its ports. It needs both, because Linux gives one client port to connections
 * to several servers.
 */
const names = new WeakMap();
function nameOf(client) {
  if (!names.has(client) && !client.connecting && client.remotePort) names.set(client, `${client.localPort}>${client.remotePort}`);
  return names.get(client);
}

/** The server's end of a client's socket. */
export const otherEnd = (client) => servers.get(nameOf(client));

/** Bytes that really went to the system; `bytesWritten` also counts what still waits in Node. */
const sent = (s) => s._bytesDispatched ?? s.bytesWritten;
/** One side said goodbye, and the other has not heard it yet. */
const closing = (a, b) => a.writableFinished && !b._readableState.ended && !b.isPaused() && !b.destroyed;

/**
 * Bytes we have stopped waiting for, for each connection, because its reader has
 * paused. As long as exactly these are missing, the connection is quiet, and the
 * next step doesn't wait for them again.
 */
const writtenOff = new WeakMap();
const missing = (c, s) => [sent(c) - s.bytesRead, sent(s) - c.bytesRead];
const arrived = (c, s) => {
  const off = writtenOff.get(c) ?? [0, 0];
  return missing(c, s).every((n, i) => n === 0 || n === off[i]);
};
function writeOff() {
  for (const c of clients) {
    const s = otherEnd(c);
    if (s && !c.destroyed && !s.destroyed) writtenOff.set(c, missing(c, s));
  }
}

/** Anything still on its way? The counters are returned too, to see whether something moves. */
function traffic() {
  let busy = false;
  let connecting = false;
  let moved = 0;
  for (const c of clients) {
    const s = otherEnd(c);
    if (c.destroyed) {
      if (!s || s.destroyed) {
        clients.delete(c);
        servers.delete(nameOf(c));
      } else busy = true;
      continue;
    }
    moved += c.bytesRead + sent(c);
    if (c.connecting || (!s && nameOf(c))) busy = connecting = true;
    // Broken before anybody could ask for its ports: the error is on its way.
    else if (!s) busy = true;
    else {
      moved += s.bytesRead + sent(s);
      if (s.destroyed || !arrived(c, s) || closing(c, s) || closing(s, c)) busy = true;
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
    } else if (!busy) quiet += 1;
    else if (now() - since > (connecting ? GIVE_UP_CONNECTING_MS : GIVE_UP_MS)) {
      writeOff();
      quiet += 1;
    }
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
