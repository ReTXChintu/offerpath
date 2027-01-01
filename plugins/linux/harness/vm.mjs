// The Linux plugin's computer: a PC in WebAssembly (v86) that runs a real
// Debian 12. It is used by the harness (one fresh machine per check, restored
// from a saved state) and by the pack build that makes that state
// (scripts/playgrounds/linux-vm/build-vm.mjs).
//
// The machine has no network card and no way to this computer's files: it sees
// a disk image (read only here; what it writes stays in memory) and one
// console line (hvc0) to an agent inside, which runs what it is sent.
//
// Its clock is this process's clock plus the time it has skipped: when every
// process in the machine sleeps, the time until the next timer is jumped over.
// So `sleep 60`, a 5-second connection timeout or systemd's restart delay cost
// no real time, and still take exactly as long inside the machine.
import { pathToFileURL } from 'node:url';

let skipped = 0;
const realNow = performance.now.bind(performance);
const realDate = Date.now.bind(Date);

/** Loads v86 with the machine's clock in place of the process's own. */
async function loadV86(file) {
  const now = performance.now;
  performance.now = () => realNow() + skipped;
  try {
    return (await import(pathToFileURL(file).href)).V86;
  } finally {
    performance.now = now;
  }
}

/**
 * Starts a machine. `options` are v86's own (memory_size, bzimage, hda,
 * initial_state …). Returns { emulator, console, now(), request(bytes), … }.
 */
export async function startMachine({ v86, wasm, ...options }) {
  const V86 = await loadV86(v86);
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
  let reading = 0;
  emulator.add_listener('ide-read-start', () => reading++);
  emulator.add_listener('ide-read-end', () => reading--);
  const machine = {
    emulator,
    /** While true, idle time is jumped over. */
    fast: false,
    /** Milliseconds on the machine's own clock. */
    now: () => realNow() + skipped,
    realNow,
    realDate,
    skipped: () => skipped,
  };
  const core = emulator.v86;
  core.yield = function (t, tick) {
    if (t < 1) setImmediate(() => this.yield_callback(tick));
    else if (machine.fast && reading === 0) {
      skipped += t;
      setImmediate(() => this.yield_callback(tick));
    } else setTimeout(() => this.yield_callback(tick), Math.min(t, machine.fast ? 1 : t));
  };
  return machine;
}
