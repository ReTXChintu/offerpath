import assert from 'node:assert/strict';

export const tests = {
  async 'a normal checkout'(lab) {
    const { reply } = await lab.checkout({ orderId: 'o1', total: 900 });
    assert.equal(reply?.status, 201);
    assert.equal(lab.charges.length, 1);
  },

  async 'recommendations is down'(lab) {
    lab.net.down('recommendations');
    const { reply } = await lab.checkout({ orderId: 'o1', total: 900 });
    assert.equal(reply?.status, 201);
    assert.deepEqual(reply.recommendations, []);
  },

  async 'recommendations is slow'(lab) {
    lab.net.latency('recommendations', 60_000);
    const { reply, seconds } = await lab.checkout({ orderId: 'o1', total: 900 });
    assert.equal(reply?.status, 201);
    assert.ok(seconds <= 3, `the user waited ${seconds} seconds`);
  },

  async "the payment's reply gets lost"(lab) {
    lab.net.dropReplies('payments', 1);
    const { reply } = await lab.checkout({ orderId: 'o1', total: 900 });
    assert.equal(reply?.status, 201);
    assert.equal(lab.charges.length, 1);
  },
};
