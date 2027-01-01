import assert from 'node:assert';
import { once } from 'node:events';

const watch = (client, id) => client.WatchOrder({ id }, { deadline: Date.now() + 1000 });

export const tests = {
  async life({ client, orders }) {
    orders.set('a', 'COOKING');
    const call = watch(client, 'a');
    const [first] = await once(call, 'data');
    assert.equal(first.status, 'COOKING');
    orders.set('a', 'DELIVERED');
    const [last] = await once(call, 'data');
    assert.equal(last.status, 'DELIVERED');
    const [end] = await once(call, 'status');
    assert.equal(end.code, 0);

    const late = watch(client, 'a');
    late.resume();
    const [again] = await once(late, 'status');
    assert.equal(again.code, 0);
  },
  async trouble({ client, orders }) {
    const unknown = watch(client, 'zzz');
    unknown.resume();
    const [error] = await once(unknown, 'error');
    assert.equal(error.code, 5);

    orders.set('b', 'COOKING');
    const call = watch(client, 'b');
    call.on('error', () => {});
    await once(call, 'data');
    call.cancel();
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(orders.listeners(), 0);
  },
};
