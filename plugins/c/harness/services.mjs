// The C and C++ plugins' shared service, started once per Node helper
// (plugin.json `runtime.services`; docs/learn.md, "The C and C++ runner").
//
// It starts no process. It only compiles, once, what every check needs: the
// check runtime and, for C++, the precompiled standard headers. That takes a
// few seconds the first time after an install (up to about 20 on a busy
// computer), and the helper waits for services before a run's time limits
// begin, so the first check is never stopped for being slow to prepare.
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { warmUp } from './index.mjs';
import { toolchainPaths } from './toolchain.mjs';

export async function start({ root }) {
  const started = Date.now();
  // The C++ plugin's pack is the one with libc++.
  const lang = existsSync(join(toolchainPaths(root).lib, 'libc++.a')) ? 'cpp' : 'c';
  try {
    await warmUp(root, lang);
  } catch {
    // The check itself reports what is wrong, in the learner's words.
    return { warmed: false };
  }
  return { warmed: true, lang, ms: Date.now() - started };
}

export async function stop() {}
