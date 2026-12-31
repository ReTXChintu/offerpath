// Runs in the Node helper as long as it lives. Every check run starts a server
// of its own (server.mjs) and stops it; this one only cleans up after a run
// that could not: killed at its time limit, or out of memory.
import { serverBinary, sweepServers } from './server.mjs';

let timer = null;
let root = null;

export async function start(options) {
  root = options.root;
  serverBinary(root); // a clear message now, not in every check
  await sweepServers(root);
  timer = setInterval(() => void sweepServers(root), 3000);
  timer.unref();
  return {};
}

export async function stop() {
  clearInterval(timer);
  if (root) await sweepServers(root, { all: true });
}
