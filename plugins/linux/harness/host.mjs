// The process that holds the Linux plugin's machine, one per Node helper
// (services.mjs starts it). A check connects to its pipe, has the machine for
// itself as long as it stays connected, and leaves it behind: the machine is
// then taken back to its saved state, ready before the next check asks.
//
//   in:  { id, op: 'put' | 'read' | 'stat' | 'exec' | 'type', args }
//   out: { type: 'yours' }, then { id, value } or { id, error, why? }
import { createServer } from 'node:net';
import { createInterface } from 'node:readline';

import { openMachine } from './vm.mjs';

const [root, pipe] = process.argv.slice(2);
process.on('disconnect', () => process.exit(0));

const machine = await openMachine(root);
let link = await machine.fresh();

let turn = Promise.resolve();
const server = createServer((socket) => {
  const gone = new Promise((resolve) => socket.once('close', resolve));
  socket.on('error', () => undefined);
  const send = (msg) => socket.writable && socket.write(`${JSON.stringify(msg)}\n`);
  let mine = false;
  createInterface({ input: socket }).on('line', async (text) => {
    if (!mine) return;
    const { id, op, args } = JSON.parse(text);
    try {
      send({ id, value: await link[op](...args.map((a) => a ?? undefined)) });
    } catch (e) {
      send({ id, error: e.message, why: e.why });
    }
  });
  turn = turn.then(async () => {
    if (socket.destroyed) return;
    mine = true;
    send({ type: 'yours' });
    await gone;
    mine = false;
    link = await machine.fresh();
  });
  turn.catch((e) => {
    process.stderr.write(`${e.stack}\n`);
    process.exit(1);
  });
});
server.listen(pipe, () => process.send({ type: 'ready' }));
