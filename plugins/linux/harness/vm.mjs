// The Linux plugin's computer: a PC in WebAssembly (v86) that runs a real
// Debian 12. It is used by the machine host (host.mjs, one per Node helper) and
// by the pack build that makes the machine (scripts/playgrounds/linux-vm).
//
// The machine has no network card and no way to this computer's files: it sees
// a disk image (read only here; what it writes stays in memory) and one
// console line (hvc0) to an agent inside, which runs what it is sent.
//
// Its clock counts the work it does (MIPS below), not this computer's time, and
// when every process in the machine sleeps, the time until the next timer is
// jumped over. So `sleep 60`, a 5-second connection timeout or systemd's
// restart delay cost no real time and still take exactly as long inside, and a
// check goes the same way on a busy laptop as on an idle one.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import v8 from 'node:v8';
import { zstdDecompressSync } from 'node:zlib';

const PAGE = 4096;
/** Instructions per millisecond of the machine's own time: as if it were a PC with 250 MIPS. */
const PER_MS = 250_000;
/** The console line takes at most 4 KB at a time and drops the rest, so longer data goes in pieces. */
const PIECE = 3000;
/** Instructions one request (or one typed line) may take before it counts as endless: 8 seconds on such a PC. */
const WORK = 2e9;
const realNow = performance.now.bind(performance);

/** The machine's clock in milliseconds: the work done so far, and the idle time jumped over. */
const clock = {
  ms: 0,
  seen: 0,
  counter: () => 0,
  now() {
    const count = this.counter();
    this.ms += ((count - this.seen) >>> 0) / PER_MS;
    this.seen = count;
    return this.ms;
  },
};

const copy = (buf) => {
  const c = new Uint8Array(buf.length);
  c.set(buf);
  return c.buffer;
};

/** Loads v86 with the machine's clock in place of the process's own. */
async function loadV86(file) {
  const now = performance.now;
  performance.now = () => clock.now();
  try {
    return (await import(pathToFileURL(file).href)).V86;
  } finally {
    performance.now = now;
  }
}

/** Starts a machine. `options` are v86's own (memory_size, bzimage, hda, initial_state …). */
export async function startMachine({ v86, wasm, ...options }) {
  const V86 = await loadV86(v86);
  // The emulator itself is worth compiling well; the small pieces of code it
  // makes for the machine's programs run a few times only. V8 has one switch
  // for both, so it is turned in between (measured: 1.5 to 2 times as fast).
  v8.setFlagsFromString('--no-liftoff');
  v8.setFlagsFromString('--no-wasm-lazy-compilation');
  const emulator = new V86({
    wasm_path: wasm,
    vga_memory_size: 2 * 1024 * 1024,
    disable_keyboard: true,
    disable_mouse: true,
    disable_speaker: true,
    virtio_console: { type: 'none' },
    autostart: false,
    ...options,
  });
  await new Promise((resolve, reject) => {
    emulator.add_listener('emulator-loaded', resolve);
    emulator.add_listener('download-error', (e) => reject(new Error(`Could not read ${e.file_name}`)));
  });
  v8.setFlagsFromString('--liftoff');
  v8.setFlagsFromString('--liftoff-only');
  clock.counter = () => emulator.get_instruction_counter() >>> 0;
  let reading = 0;
  emulator.add_listener('ide-read-start', () => reading++);
  emulator.add_listener('ide-read-end', () => reading--);
  const machine = {
    emulator,
    /** Milliseconds on the machine's own clock. */
    now: () => clock.now(),
    setNow(ms) {
      clock.now();
      clock.ms = ms;
      reading = 0;
    },
    /** Instructions the machine has run (a 32-bit counter that wraps). */
    work: () => clock.counter(),
  };
  emulator.v86.yield = function (t, tick) {
    if (reading > 0) setTimeout(() => this.yield_callback(tick), 1);
    else {
      // A little even for "now": a sleeping machine does no work, so its clock would stand still.
      clock.ms += Math.max(t, 0.005);
      setImmediate(() => this.yield_callback(tick));
    }
  };
  return machine;
}

/**
 * The pack's machine (pack-data/machine), awake. `fresh()` takes it back to the
 * saved moment: only memory pages that differ are written, and the code v86
 * has compiled for the pages that don't stays, so every check finds a machine
 * that is already warm (0.2 to 0.4 s instead of 2 to 6 s for a new process).
 */
export async function openMachine(root) {
  const dir = join(root, 'pack-data', 'machine');
  const about = JSON.parse(readFileSync(join(dir, 'machine.json'), 'utf8'));
  const state = copy(zstdDecompressSync(readFileSync(join(dir, 'state.zst'))));
  const machine = await startMachine({
    v86: join(root, 'node_modules', 'v86', 'build', 'libv86.mjs'),
    wasm: join(root, 'node_modules', 'v86', 'build', 'v86.wasm'),
    memory_size: about.memory,
    bios: { buffer: copy(readFileSync(join(dir, 'seabios.bin'))) },
    vga_bios: { buffer: copy(readFileSync(join(dir, 'vgabios.bin'))) },
    hda: { url: join(dir, 'disk.img'), async: true, size: about.disk },
  });
  const { cpu } = machine.emulator.v86;
  const memory = () => Buffer.from(cpu.mem8.buffer, cpu.mem8.byteOffset, cpu.mem8.length);
  const zero = Buffer.alloc(PAGE);
  /** Page number → its place in the state's packed memory, or -1 for an empty page. */
  let places = null;
  const unpack = cpu.unpack_memory.bind(cpu);
  const forget = cpu.jit_clear_cache;
  cpu.unpack_memory = (bitmap, packed) => {
    if (!places) {
      unpack(bitmap, packed);
      const mem = memory();
      places = new Int32Array(mem.length / PAGE);
      let used = 0;
      for (let p = 0; p < places.length; p++)
        places[p] = mem.compare(zero, 0, PAGE, p * PAGE, (p + 1) * PAGE) === 0 ? -1 : used++ * PAGE;
      if (used * PAGE !== packed.length) throw new Error('The machine’s saved memory has an unknown form.');
      cpu.jit_clear_cache = () => undefined;
      return;
    }
    const mem = memory();
    const saved = Buffer.from(packed.buffer, packed.byteOffset, packed.length);
    for (let p = 0; p < places.length; p++) {
      const at = p * PAGE;
      const from = places[p];
      if (from < 0 ? mem.compare(zero, 0, PAGE, at, at + PAGE) === 0 : mem.compare(saved, from, from + PAGE, at, at + PAGE) === 0) continue;
      cpu.jit_dirty_cache(at, at + PAGE);
      if (from < 0) mem.fill(0, at, at + PAGE);
      else saved.copy(mem, at, from, from + PAGE);
    }
  };
  let link = null;
  return {
    machine,
    about,
    async fresh() {
      link?.close();
      await machine.emulator.stop();
      machine.setNow(about.now);
      await machine.emulator.restore_state(state);
      link = connect(machine);
      return link;
    },
    /** Everything v86 compiled is thrown away (for the tests). */
    forget: () => forget.call(cpu),
  };
}

/** The machine didn't answer: 'busy' (it computed without end) or 'waiting' (it waited without end). */
export class MachineTimeout extends Error {
  constructor(why) {
    super(why === 'busy' ? 'The machine was busy for too long.' : 'The machine waited for too long.');
    this.why = why;
  }
}

/** Talks to the agent in the machine (scripts/playgrounds/linux-vm/rootfs/usr/local/sbin/lab-agent). */
export function connect(machine) {
  const { emulator } = machine;
  let buf = Buffer.alloc(0);
  let chunks = [];
  let wake = null;
  let broken = null;
  const hear = (bytes) => {
    chunks.push(Buffer.from(bytes));
    wake?.();
  };
  emulator.add_listener('virtio-console0-output-bytes', hear);
  const send = (data) => emulator.bus.send('virtio-console0-input-bytes', new Uint8Array(data));
  const take = () => {
    buf = Buffer.concat([buf, ...chunks]);
    chunks = [];
  };

  /** More bytes from the machine, or an error past a limit: work it may do, its own time it may wait. */
  const more = (limit) =>
    new Promise((resolve, reject) => {
      if (chunks.length) {
        take();
        resolve();
        return;
      }
      const timer = setInterval(() => {
        const work = machine.work();
        limit.work -= (work - limit.seen) >>> 0;
        limit.seen = work;
        const busy = limit.work < 0 || realNow() > limit.real;
        if (!busy && machine.now() < limit.machine) return;
        done();
        broken = new MachineTimeout(busy ? 'busy' : 'waiting');
        reject(broken);
      }, 50);
      const done = () => {
        clearInterval(timer);
        wake = null;
      };
      wake = () => {
        done();
        take();
        resolve();
      };
    });
  const line = async (limit) => {
    let at;
    while ((at = buf.indexOf(10)) < 0) await more(limit);
    const s = buf.toString('utf8', 0, at);
    buf = buf.subarray(at + 1);
    return s;
  };
  const bytes = async (n, limit) => {
    while (buf.length < n) await more(limit);
    const b = buf.subarray(0, n);
    buf = buf.subarray(n);
    return b.toString('utf8');
  };

  let last = Promise.resolve();
  /** One request at a time; the machine only runs while there is one. */
  const request = (head, body, read, { work = WORK, realMs = 90_000, machineMs = 3_600_000 } = {}) => {
    const turn = last.then(async () => {
      if (broken) throw broken;
      const limit = { work, seen: machine.work(), real: realNow() + realMs, machine: machine.now() + machineMs };
      await emulator.run();
      try {
        if (body === null) send(Buffer.from(`${head}\n`));
        else {
          send(Buffer.concat([Buffer.from(`${head} ${body.length}\n`), body.subarray(0, PIECE)]));
          // The agent asks for each further piece.
          for (let at = PIECE; at < body.length; at += PIECE) {
            await line(limit);
            send(body.subarray(at, at + PIECE));
          }
        }
        return await read(limit);
      } finally {
        await emulator.stop();
      }
    });
    last = turn.catch(() => undefined);
    return turn;
  };
  const name = (path) => path.replace(/[% \n]/g, (c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`);

  return {
    close() {
      emulator.remove_listener('virtio-console0-output-bytes', hear);
      broken ??= new Error('This machine has gone.');
    },
    /** Writes a file; missing folders are made and belong to the same user. */
    put: (path, text, { mode = '644', owner = 'dev' } = {}) =>
      request(`put ${name(path)} ${mode} ${owner}`, Buffer.from(text), async (limit) => {
        const s = await line(limit);
        if (s !== 'ok') throw new Error(s);
      }),
    /** A file's text, or null when there is no such file. */
    read: (path) =>
      request(`read ${name(path)}`, null, async (limit) => {
        const n = Number((await line(limit)).split(' ')[1]);
        return n < 0 ? null : bytes(n, limit);
      }),
    /** { type, mode, owner, group, size, inode, links, target } or null; a link is not followed. */
    stat: (path) =>
      request(`stat ${name(path)}`, null, async (limit) => {
        const [, type, mode, owner, group, size, inode, links, target] = (await line(limit)).split(' ');
        if (type === '-') return null;
        return { type, mode, owner, group, size: Number(size), inode: Number(inode), links: Number(links), target: target ? decodeURIComponent(target) : null };
      }),
    /** Runs a script with bash -c: { code, out, err }. `code` is 'timeout' after `seconds` of the machine's time. */
    exec: (script, { user = 'root', seconds = 120, ...limits } = {}) =>
      request(`exec ${user} ${seconds}`, Buffer.from(script), async (limit) => {
        const [, code, out, err] = (await line(limit)).split(' ');
        return { code: code === 'timeout' ? code : Number(code), out: await bytes(Number(out), limit), err: await bytes(Number(err), limit) };
      }, limits),
    /**
     * Types lines into the user's terminal: { lines: [{ text, prompt, out, code }], end }. A line's
     * `code` is its exit code as text, '-' when bash waits for the rest of a command, 'timeout' or
     * 'gone:<code>'; `end` is 'done', 'timeout' or 'gone'.
     */
    type: (text, { user = 'dev', seconds = 300, ...limits } = {}) =>
      request(`type ${user} ${seconds}`, Buffer.from(text), async (limit) => {
        const typed = text.split('\n');
        const lines = [];
        for (;;) {
          const [what, code, prompt, out] = (await line(limit)).split(' ');
          limit.work = WORK;
          if (what === 'end') return { lines, end: code };
          lines.push({ text: typed[lines.length], code, prompt: await bytes(Number(prompt), limit), out: await bytes(Number(out), limit) });
        }
      }, limits),
  };
}
