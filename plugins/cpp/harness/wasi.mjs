// A very small WASI (preview1) for the C and C++ plugins' check programs.
//
// The learner's code runs as WebAssembly with only what is here: it can print
// (stdout and stderr are collected), read the clock, get random bytes and
// exit. There is no file system, no network, no environment and no way to
// start a process: every other WASI call answers "not supported". That is
// the sandbox, so Node's own `node:wasi` (which can open folders) is not used.
import { randomFillSync } from 'node:crypto';

const ESUCCESS = 0;
const EBADF = 8;
const ENOSYS = 52;
const ESPIPE = 70;

/** proc_exit: thrown through the WebAssembly frames to end the program. */
export class Exit extends Error {
  constructor(code) {
    super(`exit(${code})`);
    this.code = code;
  }
}

/**
 * `{ imports, bind(instance), output }`. `args` are the program's arguments
 * (argv[0] included); `onLine(fd, text)` gets each printed line; at most
 * `maxBytes` of output are kept, the rest is dropped and counted.
 */
export function createWasi({ args = ['lab'], onLine, maxBytes = 200_000 }) {
  let memory;
  const view = () => new DataView(memory.buffer);
  const bytes = () => new Uint8Array(memory.buffer);
  const encoder = new TextEncoder();
  const decoder = new TextDecoder('utf-8');
  const encoded = args.map((a) => encoder.encode(`${a}\0`));
  const pending = { 1: '', 2: '' };
  const output = { bytes: 0, dropped: 0 };

  const flush = (fd, all) => {
    let text = pending[fd];
    let at;
    while ((at = text.indexOf('\n')) >= 0) {
      onLine(fd, text.slice(0, at).replace(/\r$/, ''));
      text = text.slice(at + 1);
    }
    if (all && text) {
      onLine(fd, text);
      text = '';
    }
    pending[fd] = text;
  };

  const wasi = {
    args_sizes_get(countPtr, sizePtr) {
      view().setUint32(countPtr, encoded.length, true);
      view().setUint32(
        sizePtr,
        encoded.reduce((n, a) => n + a.length, 0),
        true,
      );
      return ESUCCESS;
    },
    args_get(argvPtr, bufPtr) {
      let at = bufPtr;
      encoded.forEach((arg, i) => {
        view().setUint32(argvPtr + i * 4, at, true);
        bytes().set(arg, at);
        at += arg.length;
      });
      return ESUCCESS;
    },
    environ_sizes_get(countPtr, sizePtr) {
      view().setUint32(countPtr, 0, true);
      view().setUint32(sizePtr, 0, true);
      return ESUCCESS;
    },
    environ_get: () => ESUCCESS,
    fd_write(fd, iovs, iovsLen, writtenPtr) {
      if (fd !== 1 && fd !== 2) return EBADF;
      let written = 0;
      for (let i = 0; i < iovsLen; i++) {
        const ptr = view().getUint32(iovs + i * 8, true);
        const len = view().getUint32(iovs + i * 8 + 4, true);
        written += len;
        if (output.bytes + len > maxBytes) {
          output.dropped += len;
          continue;
        }
        output.bytes += len;
        // A copy: the memory can grow (and move) while the text is being decoded later.
        pending[fd] += decoder.decode(bytes().slice(ptr, ptr + len));
      }
      flush(fd, false);
      view().setUint32(writtenPtr, written, true);
      return ESUCCESS;
    },
    fd_read(fd, _iovs, _iovsLen, readPtr) {
      if (fd !== 0) return EBADF;
      view().setUint32(readPtr, 0, true); // end of input
      return ESUCCESS;
    },
    fd_close: (fd) => (fd <= 2 ? ESUCCESS : EBADF),
    fd_seek: (fd) => (fd <= 2 ? ESPIPE : EBADF),
    fd_fdstat_get(fd, statPtr) {
      if (fd > 2) return EBADF;
      const v = view();
      v.setUint8(statPtr, 2); // a character device, so stdout is line buffered
      v.setUint16(statPtr + 2, 0, true);
      v.setBigUint64(statPtr + 8, 0xffffffffn, true);
      v.setBigUint64(statPtr + 16, 0xffffffffn, true);
      return ESUCCESS;
    },
    fd_fdstat_set_flags: () => ENOSYS,
    fd_prestat_get: () => EBADF, // no folders are open
    fd_prestat_dir_name: () => EBADF,
    clock_time_get(id, _precision, timePtr) {
      const now =
        id === 0 ? BigInt(Date.now()) * 1_000_000n : BigInt(Math.round(performance.now() * 1e6));
      view().setBigUint64(timePtr, now, true);
      return ESUCCESS;
    },
    clock_res_get(_id, resPtr) {
      view().setBigUint64(resPtr, 1000n, true);
      return ESUCCESS;
    },
    random_get(ptr, len) {
      randomFillSync(bytes(), ptr, len);
      return ESUCCESS;
    },
    sched_yield: () => ESUCCESS,
    proc_exit(code) {
      throw new Exit(code);
    },
  };

  return {
    /** Every WASI function the module imports; the ones not above answer "not supported". */
    importsFor(module) {
      const imports = {};
      for (const { module: from, name, kind } of WebAssembly.Module.imports(module)) {
        if (from !== 'wasi_snapshot_preview1' || kind !== 'function') continue;
        imports[name] = wasi[name] ?? (() => ENOSYS);
      }
      return imports;
    },
    bind(instance) {
      memory = instance.exports.memory;
    },
    /** Hands over what was printed without a final newline. */
    finish() {
      flush(1, true);
      flush(2, true);
      return output;
    },
  };
}
