// A check's side of the machine host (host.mjs): the same calls as the machine
// link in vm.mjs (put, read, stat, exec, type), over the host's pipe. The
// machine belongs to this check until the connection closes.
import { connect as connectPipe } from 'node:net';
import { createInterface } from 'node:readline';

import { MachineTimeout } from './vm.mjs';

export async function borrowMachine(pipe) {
  // A host that is just starting again isn't listening yet: try for a while.
  let socket;
  for (let attempt = 0; ; attempt++) {
    try {
      socket = await new Promise((resolve, reject) => {
        const s = connectPipe(pipe, () => resolve(s));
        s.once('error', reject);
      });
      break;
    } catch (e) {
      if (attempt === 60) throw new Error(`The lab’s machine doesn’t answer (${e.code}). Try again in a moment.`);
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  const waiting = new Map();
  let yours;
  const mine = new Promise((resolve, reject) => (yours = { resolve, reject }));
  let id = 0;
  createInterface({ input: socket }).on('line', (text) => {
    const msg = JSON.parse(text);
    if (msg.type === 'yours') {
      yours.resolve();
      return;
    }
    const { resolve, reject } = waiting.get(msg.id);
    waiting.delete(msg.id);
    if (msg.error === undefined) resolve(msg.value);
    else reject(msg.why ? new MachineTimeout(msg.why) : new Error(msg.error));
  });
  socket.on('error', () => undefined);
  socket.on('close', () => {
    const e = new Error('The lab’s machine ended while it was in use.');
    yours.reject(e);
    for (const w of waiting.values()) w.reject(e);
  });
  await mine;
  const call =
    (op) =>
    (...args) =>
      new Promise((resolve, reject) => {
        waiting.set(++id, { resolve, reject });
        socket.write(`${JSON.stringify({ id, op, args })}\n`);
      });
  return { put: call('put'), read: call('read'), stat: call('stat'), exec: call('exec'), type: call('type'), close: () => socket.destroy() };
}
