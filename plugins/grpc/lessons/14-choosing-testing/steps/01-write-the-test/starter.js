import assert from 'node:assert/strict';
import { status } from '@grpc/grpc-js';

const soon = () => new Date(Date.now() + 2000);
const pause = (ms = 50) => new Promise((resolve) => setTimeout(resolve, ms));

/** Everything a stream brings, when it has ended. */
function collect(call) {
  const messages = [];
  return new Promise((resolve) => {
    call.on('data', (order) => messages.push(order.status));
    call.on('error', () => {});
    call.on('status', ({ code }) => resolve({ messages, code }));
  });
}

export const tests = {
  async 'the stream brings something'({ client, orders }) {
    orders.set('o1', 'DELIVERED');
    const { messages } = await collect(client.WatchOrder({ id: 'o1' }, { deadline: soon() }));
    assert.ok(messages.length > 0);
  },
};
