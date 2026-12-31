import assert from 'node:assert/strict';

export const tests = {
  async 'a normal checkout'(lab) {
    const { reply } = await lab.checkout({ orderId: 'o1', total: 900 });
    assert.equal(reply?.status, 201);
    assert.equal(lab.charges.length, 1);
  },

  async 'recommendations is down'(lab) {
    // Break it, call checkout, and check what the user gets.
  },

  async 'recommendations is slow'(lab) {},

  async "the payment's reply gets lost"(lab) {},
};
