// A Node-side client for helper.mjs, for `pnpm plugins:verify` and tests.
// The desktop's own client is Rust (crates/offerpath-playgrounds); both
// speak the same line protocol.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

export const HELPER = fileURLToPath(new URL('./helper.mjs', import.meta.url));

/**
 * Starts the helper. `node` is the Node to run it with (this one by default).
 * Resolves once it says it is ready.
 */
export function startHelper({ node = process.execPath, roots = [], env } = {}) {
  const child = spawn(node, [HELPER, ...roots], {
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
    env: env ?? process.env,
  });
  const waiting = new Map();
  let stderr = '';
  let onStopped = null;
  child.stderr.on('data', (d) => {
    if (stderr.length < 50_000) stderr += d;
  });
  const ready = new Promise((resolve, reject) => {
    const rl = readline.createInterface({ input: child.stdout });
    rl.on('line', (line) => {
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        return;
      }
      if (msg.type === 'ready') resolve(msg);
      else if (msg.type === 'stopped') onStopped?.();
      else if (msg.id && waiting.has(msg.id)) {
        waiting.get(msg.id)(msg);
        waiting.delete(msg.id);
      }
    });
    child.on('exit', (code) => {
      reject(new Error(`The helper ended (exit ${code}). ${stderr.slice(-1000)}`));
      for (const w of waiting.values()) w({ type: 'result', run: null, exited: true });
      waiting.clear();
    });
  });
  const request = (msg) =>
    new Promise((resolve) => {
      const id = randomUUID();
      waiting.set(id, resolve);
      child.stdin.write(JSON.stringify({ ...msg, id }) + '\n');
    });
  return ready.then((info) => ({
    info,
    child,
    stderr: () => stderr,
    /** Runs one check; resolves to the CheckRun. */
    async run(job) {
      const reply = await request({ type: 'run', ...job });
      if (!reply.run) throw new Error(`The helper ended during a run. ${stderr.slice(-1000)}`);
      return reply.run;
    },
    ping: () => request({ type: 'ping' }),
    /** Asks it to stop; kills it if it hasn't after `graceMs`. */
    stop(graceMs = 8000) {
      return new Promise((resolve) => {
        if (child.exitCode !== null) return resolve();
        const timer = setTimeout(() => child.kill('SIGKILL'), graceMs);
        child.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
        onStopped = () => undefined;
        child.stdin.write(JSON.stringify({ type: 'stop' }) + '\n');
      });
    },
  }));
}
