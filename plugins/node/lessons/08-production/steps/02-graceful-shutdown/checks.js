const SCRIPT = `
import { appendFileSync } from 'node:fs';
import { start } from './main.mjs';
const note = (line) => appendFileSync('shutdown.log', line + '\\n');
const server = await start();
const { port } = server.address();
const base = 'http://127.0.0.1:' + port;
fetch(base + '/slow').then((r) => r.text()).then((t) => note('slow:' + t), (e) => note('slow-failed:' + e.message));
await new Promise((r) => setTimeout(r, 100));
process.emit('SIGTERM');
await new Promise((r) => setTimeout(r, 30));
try {
  const r = await fetch(base + '/ping', { signal: AbortSignal.timeout(1000) });
  note('new:' + r.status);
} catch {
  note('new:refused');
}
`;

export default async function check(ctx, t) {
  const mod = await ctx.load(['start', 'closeDb']);
  if (!mod) return;
  const run = await ctx.node(SCRIPT, { timeoutMs: 6000 });
  let log = '';
  try { log = ctx.read('shutdown.log'); } catch { /* nothing written */ }
  const lines = log.trim().split('\n').filter(Boolean);
  if (run.timedOut) {
    t.fail('The process exits after SIGTERM', 'The process was still running 6 seconds after SIGTERM. Listen for SIGTERM, close the server, then exit.');
  } else {
    t.equal(run.code, 0, 'It exits with code 0', run.code === 1 ? 'It exited with code 1: did the safety timer fire, or did something throw?' : undefined);
  }
  t.ok(lines.includes('slow:done'), 'The request in progress finishes with "done"',
    lines.some((l) => l.startsWith('slow-failed')) ? 'The running /slow request was cut off. Let server.close wait for it instead of exiting at once.' : 'The /slow request never finished.');
  t.ok(lines.includes('new:refused'), 'New connections are refused after SIGTERM', lines.some((l) => l.startsWith('new:2')) ? 'A new request was still answered after SIGTERM. Call server.close as soon as the signal arrives.' : 'The new request did not get a clear refusal.');
  t.ok(run.stdout.includes('db closed'), 'closeDb runs before the exit', 'closeDb never ran (or the process exited before it finished). Await it in the close callback.');
  t.ok(/unref\s*\(/.test(ctx.code), 'There is an unref() safety timer', 'Add a timer that forces exit code 1 after 5 seconds, and unref it.');
}
