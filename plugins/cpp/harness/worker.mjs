// The C and C++ plugins' worker thread: the compiled check program runs
// here as WebAssembly, so the harness's main thread stays free to stop it
// (harness/index.mjs ends this thread when a check runs past its time).
//
// The program is started once with "--list" (the checks' labels), then once
// per check, each time as a new instance with new memory: a crash, a leak or
// heap damage in one check never reaches the next. Messages to the harness:
//   { type: 'list', checks: [{ label, line }] }
//   { type: 'start', index }                       a check begins
//   { type: 'end', index, result }                 see `runOnce`
//   { type: 'finished' }
import { parentPort, workerData } from 'node:worker_threads';

import { createWasi, Exit } from './wasi.mjs';

Error.stackTraceLimit = 16;
const post = (message) => parentPort.postMessage(message);
const decoder = new TextDecoder('utf-8');

/** Frames of the runtime, libc and libc++: not the learner's functions. */
const NOT_THEIRS =
  /^(lab_|__wrap_|__real_|__ubsan|__stack_chk|__cxa_|__main_|__original_main|__wasm_|_start$|main$|abort$|malloc$|calloc$|realloc$|free$|strdup$|aligned_alloc$|operator new|operator delete|std::|void std::|decltype|void lab::|lab::|bool lab::|\$)/;

/** "int Stack<int>::max_of<int>(int, char const*)" → "Stack::max_of": no arguments, template arguments or return type. */
function plainName(name) {
  let out = '';
  let depth = 0;
  for (const ch of name) {
    if (ch === '<') depth++;
    else if (ch === '>') depth = Math.max(0, depth - 1);
    else if (ch === '(' && depth === 0) break;
    else if (depth === 0) out += ch;
  }
  return out.trim().split(/\s+/).pop() ?? '';
}

/** The learner's function names in a stack, innermost first: "List::push", "make_node". */
function theirFrames(stack, most = 3) {
  const names = [];
  for (const line of String(stack ?? '').split('\n')) {
    const m = /^\s*at (.+?) \((?:wasm:\/\/|<anonymous>:wasm-function)/.exec(line);
    if (!m) continue;
    // V8 writes "program.wasm.list_push": the module's name, then the function's.
    let name = m[1].trim().replace(/^.*?\.wasm\./, '');
    if (/^wasm-function\[/.test(name)) continue;
    if (/std::__1::|__debug_less|__cxx|lab::|operator new|operator delete/.test(name.split('(')[0])) continue;
    name = plainName(name);
    if (!name || NOT_THEIRS.test(name)) continue;
    if (names.at(-1) !== name) names.push(name);
    if (names.length === most) break;
  }
  return names;
}

const module = new WebAssembly.Module(workerData.wasm);

/**
 * One run of the program with these arguments. Returns
 * `{ list, fails, notes, lines, done, exit, trap, frames, stackPointer, dropped }`.
 */
function runOnce(args) {
  const out = { list: [], fails: [], notes: [], lines: [], done: null, exit: null, trap: null };
  const stacks = new Map();
  let memory;
  const text = (ptr) => {
    if (!ptr) return undefined;
    const bytes = new Uint8Array(memory.buffer);
    let end = ptr;
    while (end < bytes.length && bytes[end] !== 0) end++;
    return decoder.decode(bytes.slice(ptr, end));
  };
  const wasi = createWasi({
    args,
    onLine: (fd, line) => {
      if (out.lines.length < 400) out.lines.push(fd === 2 ? { err: line } : { out: line });
    },
  });
  const lab = {
    list: (index, label, line) => out.list.push({ index, label: text(label), line }),
    fail: (kind, message, expected, got, allocId) => {
      if (out.fails.length >= 8) return;
      out.fails.push({
        kind,
        message: text(message) ?? '',
        expected: text(expected),
        got: text(got),
        allocatedIn: allocId ? theirFrames(stacks.get(allocId)) : [],
        // Where the mistake was noticed (not for a leak: that is the end of the check).
        frames: kind === 3 ? [] : theirFrames(new Error().stack),
      });
    },
    note: (ptr) => {
      if (out.notes.length < 8) out.notes.push(text(ptr) ?? '');
    },
    alloc: (id) => stacks.set(id, new Error().stack),
    done: (ok) => {
      out.done = ok !== 0;
    },
  };
  let instance;
  try {
    instance = new WebAssembly.Instance(module, {
      wasi_snapshot_preview1: wasi.importsFor(module),
      lab,
    });
    memory = instance.exports.memory;
    wasi.bind(instance);
    instance.exports._start();
  } catch (e) {
    if (e instanceof Exit) out.exit = e.code;
    else {
      const tag = typeof WebAssembly.Exception === 'function' && e instanceof WebAssembly.Exception;
      out.trap = tag ? 'exception' : String(e?.message ?? e);
      out.frames = theirFrames(e?.stack);
      try {
        out.stackPointer = instance?.exports.__stack_pointer?.value;
      } catch {
        /* not exported */
      }
    }
  }
  out.dropped = wasi.finish().dropped;
  return out;
}

const listed = runOnce(['lab', '--list']);
post({ type: 'list', checks: listed.list, problem: listed.trap, lines: listed.lines });

for (let index = workerData.startAt ?? 0; index < listed.list.length; index++) {
  post({ type: 'start', index });
  const result = runOnce(['lab', String(index)]);
  delete result.list;
  post({ type: 'end', index, result });
}
post({ type: 'finished' });
