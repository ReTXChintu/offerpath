// A network between a client and a server, to break on purpose.
//
//   const line = await ctx.line(port);   // line.port, line.url
//   line.cut();        // every open connection breaks (both ends notice)
//   line.freeze();     // open connections go silent: nobody is told (a dead phone, a lost NAT entry)
//   line.down(); line.up();   // new connections fail; they work again
//   line.slow(true);   // the client has stopped reading: what the server writes piles up in the server
//   line.loseReplies(true)    // the client's bytes arrive, the server's get lost on the way back
//   line.tries         // the virtual times at which somebody tried to connect, also while it was down
//   line.opened        // the virtual times of the connections that were made
//
// It passes bytes on, so it is the same for HTTP, WebSockets and gRPC.
import net from 'node:net';

import { otherEnd } from './io.mjs';

export async function createLine(clock, target) {
  const pairs = new Set();
  const opened = [];
  const tries = [];
  let replies = true;
  let isDown = false;
  let isSlow = false;
  const server = net.createServer((near) => {
    near.on('error', () => {});
    // Small pieces go out at once. Otherwise Linux holds some back for 40 real ms.
    near.setNoDelay(true);
    tries.push(clock.now());
    if (isDown) return void near.destroy();
    opened.push(clock.now());
    const far = net.connect({ host: '127.0.0.1', port: target, noDelay: true });
    const pair = { near, far, frozen: false };
    pairs.add(pair);
    far.on('error', () => {});
    far.on('connect', () => isSlow && hold(pair));
    // Frozen: the bytes are taken and thrown away, and a goodbye is not passed on.
    near.on('data', (d) => pair.frozen || far.write(d));
    far.on('data', (d) => pair.frozen || !replies || near.write(d));
    near.on('end', () => pair.frozen || far.end());
    far.on('end', () => pair.frozen || near.end());
    near.on('close', () => (pair.frozen ? null : far.destroy(), pairs.delete(pair)));
    far.on('close', () => pair.frozen || near.destroy());
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  server.unref();

  /**
   * Holds back what the server writes: its socket says "not yet" as it does when
   * the other side's window is full, so Node keeps the rest in memory
   * (`bufferedAmount`, `writableLength`). Exact, where the system's own buffers
   * have another size on every computer.
   */
  function hold(pair) {
    const s = otherEnd(pair.far);
    if (!s || pair.held) return;
    pair.held = [];
    s._writeGeneric = (...args) => pair.held.push(args);
    pair.release = () => {
      delete s._writeGeneric;
      const held = pair.held;
      pair.held = null;
      for (const args of held) if (!s.destroyed) s._writeGeneric(...args);
    };
    s.once('close', () => {
      // The socket was ended by the server: what was held will never be sent.
      for (const args of pair.held ?? []) args[3]?.(new Error('closed'));
      pair.held = null;
    });
  }

  return {
    port: server.address().port,
    url: `http://127.0.0.1:${server.address().port}`,
    opened,
    tries,
    get open() {
      return pairs.size;
    },
    cut() {
      for (const p of pairs) {
        p.near.destroy();
        p.far.destroy();
      }
    },
    freeze() {
      for (const p of pairs) p.frozen = true;
    },
    down() {
      isDown = true;
      this.cut();
    },
    up() {
      isDown = false;
    },
    loseReplies(on) {
      replies = !on;
    },
    slow(on) {
      isSlow = on;
      for (const p of pairs) {
        if (on) hold(p);
        else if (p.held) p.release();
      }
    },
    close() {
      this.cut();
      server.close();
    },
  };
}
