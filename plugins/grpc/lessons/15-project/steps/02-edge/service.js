import { status as code } from '@grpc/grpc-js';

export function createTracking() {
  const orders = new Map();
  let open = 0;

  /** Sends one update; the stream is over after the last one. */
  function push(call, update) {
    call.write(update);
    if (update.status === 'DELIVERED') call.end();
  }

  function Report(call, callback) {
    const { reportId, orderId, status, lat, lng } = call.request;
    if (!orderId || !(lat >= -90 && lat <= 90)) {
      return callback({ code: code.INVALID_ARGUMENT, details: 'order_id and a valid lat are required.' });
    }
    const order = orders.get(orderId) ?? { updates: [], reports: new Map(), watchers: new Set() };
    const known = order.reports.get(reportId);
    if (known) return callback(null, { version: known });
    if (order.updates.at(-1)?.status === 'DELIVERED') {
      return callback({ code: code.FAILED_PRECONDITION, details: 'The order is delivered.' });
    }

    const update = { orderId, version: order.updates.length + 1, status, lat, lng };
    orders.set(orderId, order);
    order.updates.push(update);
    order.reports.set(reportId, update.version);
    for (const watcher of order.watchers) push(watcher, update);
    callback(null, { version: update.version });
  }

  function Track(call) {
    const { orderId, after } = call.request;
    const order = orders.get(orderId);
    if (!order) return call.emit('error', { code: code.NOT_FOUND, details: `There is no order ${orderId}.` });

    open += 1;
    order.watchers.add(call);
    call.once('cancelled', () => {
      open -= 1;
      order.watchers.delete(call);
    });
    for (const update of order.updates.slice(after)) push(call, update);
    if (order.updates.length <= after && order.updates.at(-1).status === 'DELIVERED') call.end();
  }

  return { handlers: { Report, Track }, watching: () => open };
}
