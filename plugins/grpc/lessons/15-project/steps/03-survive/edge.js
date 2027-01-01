import { status } from '@grpc/grpc-js';

import { createSender } from './sender.js';

const REOPEN_MS = 1000;

export function createEdge({ tracking, mayTrack }) {
  function connect(ws, user) {
    const orders = new Map();
    const { send } = createSender(ws);

    function open(orderId, entry) {
      entry.call = tracking.Track({ orderId, after: entry.version });
      entry.call.on('data', (update) => {
        entry.version = update.version;
        send({ type: 'update', ...update });
      });
      entry.call.on('error', () => {});
      entry.call.on('status', ({ code }) => {
        if (orders.get(orderId) !== entry) return;
        if (code === status.UNAVAILABLE) {
          entry.timer = setTimeout(() => open(orderId, entry), REOPEN_MS);
          return;
        }
        orders.delete(orderId);
        if (code === status.OK) send({ type: 'done', orderId });
        else send({ type: 'error', orderId, error: status[code] });
      });
    }

    function untrack(orderId) {
      const entry = orders.get(orderId);
      if (!entry) return;
      orders.delete(orderId);
      clearTimeout(entry.timer);
      entry.call.cancel();
    }

    ws.on('message', (raw) => {
      const { type, orderId, after = 0 } = JSON.parse(raw);
      if (type === 'untrack') return untrack(orderId);
      if (type !== 'track' || orders.has(orderId)) return;
      if (!mayTrack(user, orderId)) return send({ type: 'error', orderId, error: 'FORBIDDEN' });
      const entry = { version: after, call: null, timer: null };
      orders.set(orderId, entry);
      open(orderId, entry);
    });
    ws.on('close', () => [...orders.keys()].forEach(untrack));
  }

  return { connect };
}
