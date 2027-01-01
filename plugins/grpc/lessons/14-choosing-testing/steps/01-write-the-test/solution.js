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
  async 'sends the order, each change, and ends after DELIVERED'({ client, orders }) {
    orders.set('o1', 'COOKING');
    const result = collect(client.WatchOrder({ id: 'o1' }, { deadline: soon() }));
    await pause();
    orders.set('o1', 'ON_THE_WAY');
    orders.set('o1', 'DELIVERED');
    assert.deepEqual(await result, {
      messages: ['COOKING', 'ON_THE_WAY', 'DELIVERED'],
      code: status.OK,
    });
  },

  async 'an unknown order is NOT_FOUND'({ client }) {
    const result = await collect(client.WatchOrder({ id: 'nope' }, { deadline: soon() }));
    assert.deepEqual(result, { messages: [], code: status.NOT_FOUND });
  },

  async 'an order that is delivered already ends at once'({ client, orders }) {
    orders.set('o1', 'DELIVERED');
    const result = await collect(client.WatchOrder({ id: 'o1' }, { deadline: soon() }));
    assert.deepEqual(result, { messages: ['DELIVERED'], code: status.OK });
  },

  async 'a cancelled call leaves no listener'({ client, orders }) {
    orders.set('o1', 'COOKING');
    const call = client.WatchOrder({ id: 'o1' }, { deadline: soon() });
    const result = collect(call);
    await pause();
    assert.equal(orders.listeners(), 1);
    call.cancel();
    await result;
    await pause();
    assert.equal(orders.listeners(), 0);
  },
};
