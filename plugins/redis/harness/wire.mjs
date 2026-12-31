// The wire between the learner's clients and the server: a small proxy on
// 127.0.0.1. It reads the commands as they pass, so checks can see what was
// really sent (which commands, how many round trips), and it can play a
// network that breaks or a process that dies between two commands.
import net from 'node:net';

/** Reads RESP commands (arrays of bulk strings) out of a byte stream. */
export function commandReader(onCommand) {
  let buffer = Buffer.alloc(0);
  const line = (from) => {
    const end = buffer.indexOf('\r\n', from);
    return end < 0 ? null : { text: buffer.toString('latin1', from, end), next: end + 2 };
  };
  return (chunk) => {
    buffer = buffer.length ? Buffer.concat([buffer, chunk]) : chunk;
    for (;;) {
      if (!buffer.length) return;
      const head = line(0);
      if (!head) return;
      if (head.text[0] !== '*') {
        // An inline command.
        buffer = buffer.subarray(head.next);
        if (head.text.trim()) onCommand(head.text.trim().split(/\s+/));
        continue;
      }
      const args = [];
      let at = head.next;
      let complete = true;
      for (let i = 0; i < Number(head.text.slice(1)); i++) {
        const size = line(at);
        const length = size && Number(size.text.slice(1));
        if (!size || buffer.length < size.next + length + 2) {
          complete = false;
          break;
        }
        args.push(buffer.toString('utf8', size.next, size.next + length));
        at = size.next + length + 2;
      }
      if (!complete) return;
      buffer = buffer.subarray(at);
      if (args.length) onCommand(args);
    }
  };
}

/** What a client sends by itself when it connects or reports, not the learner's code. */
const HOUSEKEEPING = new Set(['auth', 'hello', 'info', 'client', 'select', 'quit', 'command']);

export async function openWire({ port }) {
  let commands = [];
  let trips = 0;
  let down = false;
  let crash = null;
  let between = null;
  let nextId = 1;
  const pairs = new Set();

  const server = net.createServer((client) => {
    if (down) {
      client.destroy();
      return;
    }
    const conn = nextId++;
    const upstream = net.connect(port, '127.0.0.1');
    client.setNoDelay(true);
    upstream.setNoDelay(true);
    const pair = { conn, muted: false, end: () => (client.destroy(), upstream.destroy()) };
    pairs.add(pair);
    let answered = true;
    let own = 0;
    const read = commandReader((args) => {
      const name = args[0].toLowerCase();
      if (HOUSEKEEPING.has(name)) return;
      own++;
      commands.push({ conn, name, args: args.slice(1), at: Date.now() });
      if (between && !between.pair) between.pair = pair;
      if (crash?.when(name, args.slice(1)) && !crash.done) {
        // The process dies here: the command arrives, no answer comes back. What was sent
        // together with it still gets through (a pipeline, a transaction); anything the
        // code would send after reading the answer doesn't.
        crash.done = true;
        for (const p of pairs) p.muted = true;
        setTimeout(() => {
          for (const p of pairs) p.end();
          crash.happened();
        }, 25);
      }
    });
    client.on('data', (chunk) => {
      const before = own;
      read(chunk);
      // One round trip: something is sent after everything before it was answered.
      if (own > before && answered) {
        trips++;
        answered = false;
      }
      upstream.write(chunk);
    });
    let held = null;
    upstream.on('data', (chunk) => {
      answered = true;
      if (pair.muted) return;
      if (held) held.push(chunk);
      else if (between?.pair === pair) {
        // The server has answered; somebody else is faster than the answer.
        const { act } = between;
        between = null;
        held = [chunk];
        void act().finally(() => {
          for (const c of held) client.write(c);
          held = null;
        });
      } else client.write(chunk);
    });
    const close = () => {
      pairs.delete(pair);
      pair.end();
    };
    for (const s of [client, upstream]) {
      s.on('error', close);
      s.on('close', close);
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  return {
    port: server.address().port,
    /** The commands since the last reset, in order: `{ conn, name, args, at }`, names in lower case. */
    get commands() {
      return commands.slice();
    },
    get trips() {
      return trips;
    },
    count: (name) => commands.filter((c) => c.name === name).length,
    reset() {
      commands = [];
      trips = 0;
    },
    /** Every open connection breaks; new ones work unless `stayDown`. */
    cut({ stayDown = false } = {}) {
      down = stayDown;
      for (const p of [...pairs]) p.end();
    },
    /** New connections work again. */
    up() {
      down = false;
    },
    /** The next command for which `when(name, args)` is true arrives, and then the process is dead. Resolves when it happened. */
    crashAfter(when) {
      return new Promise((happened) => {
        crash = { when, happened, done: false };
      });
    },
    /** Runs `act` once: after the server did the next command (or what was sent together with it), and before the client gets the answer. */
    interleave(act) {
      between = { act, pair: null };
    },
    get crashed() {
      return Boolean(crash?.done);
    },
    close() {
      for (const p of [...pairs]) p.end();
      server.close();
    },
  };
}
