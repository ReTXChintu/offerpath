// Tests for the Microservices plugin's models (clock, database, network,
// RabbitMQ, Kafka) and its harness through the real Node helper:
//
//   node scripts/playgrounds/build-packs.mjs microservices --install
//   node --test plugins/microservices/deps/harness.test.mjs
//
// (In deps/, so the app doesn't ship it with the plugin's files.) What the
// lessons say about the brokers is asserted here, against the models.
import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { setTimeout as sleepFor } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { startHelper } from '@offerpath/playgrounds/node-helper/client';

import { createClock } from '../harness/clock.mjs';
import { murmur2, partitionFor } from '../harness/kafka.mjs';
import { topicMatches } from '../harness/rabbit.mjs';
import { createWorld } from '../harness/world.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(root, '..', '..');
const json = (v) => Buffer.from(JSON.stringify(v));
const body = (m) => JSON.parse((m.content ?? m.value).toString());

/** A fresh world whose clock is behind the globals for the length of one test. */
const inWorld = (fn) => async () => {
  const clock = createClock();
  const undo = clock.install();
  try {
    await fn(createWorld(clock), clock);
  } finally {
    undo();
  }
};

describe('the clock', () => {
  it(
    'runs timers in order without waiting, and Date follows',
    inWorld(async (_, clock) => {
      const seen = [];
      const t0 = Date.now();
      setTimeout(() => seen.push(['b', Date.now() - t0]), 60_000);
      setTimeout(() => seen.push(['a', Date.now() - t0]), 10);
      const cancelled = setTimeout(() => seen.push('never'), 5);
      clearTimeout(cancelled);
      const { elapsed, idle } = await clock.run();
      assert.deepEqual([seen, elapsed, idle], [[['a', 10], ['b', 60_000]], 60_000, true]);
    }),
  );
  it(
    'says when a promise is stuck and when something repeats for ever',
    inWorld(async (_, clock) => {
      assert.equal((await clock.until(new Promise(() => {}))).stuck, true);
      const every = setInterval(() => {}, 1000);
      assert.equal((await clock.run({ maxMs: 5000 })).idle, false);
      clearInterval(every);
    }),
  );
  it(
    'is behind AbortSignal.timeout, node:timers/promises and performance.now',
    inWorld(async (_, clock) => {
      const signal = AbortSignal.timeout(3000);
      const p0 = performance.now();
      assert.deepEqual(await clock.until(sleepFor(2000, 'done')), { value: 'done', elapsed: 2000 });
      assert.equal(performance.now() - p0, 2000);
      assert.equal(signal.aborted, false);
      const r = await clock.until(sleepFor(9000, null, { signal }));
      assert.deepEqual([r.error.name, r.elapsed], ['TimeoutError', 1000]);
    }),
  );
  it(
    'keeps the AsyncLocalStorage context of a timer',
    inWorld(async (_, clock) => {
      const als = new AsyncLocalStorage();
      let seen;
      als.run('request-1', () => setTimeout(() => (seen = als.getStore()), 10));
      await clock.run();
      assert.equal(seen, 'request-1');
    }),
  );
});

describe('the database', () => {
  it(
    'refuses a second row with the same id, and rolls a transaction back as a whole',
    inWorld(async ({ db }) => {
      await db.insert('orders', { id: 'o1', total: 5 });
      await assert.rejects(db.insert('orders', { id: 'o1' }), { code: 'DUPLICATE' });
      await assert.rejects(
        db.transaction(async (tx) => {
          await tx.insert('orders', { id: 'o2' });
          assert.equal((await tx.find('orders')).length, 2);
          assert.equal(await db.get('orders', 'o2'), undefined);
          throw new Error('boom');
        }),
        { message: 'boom' },
      );
      db.failNext('commit');
      await assert.rejects(db.transaction((tx) => tx.insert('orders', { id: 'o3' })), { code: 'DB_DOWN' });
      assert.deepEqual(db.rows('orders'), [{ id: 'o1', total: 5 }]);
    }),
  );
  it(
    'runs transactions one at a time, and updates with a function',
    inWorld(async ({ db }, clock) => {
      await db.insert('stock', { id: 's', left: 1 });
      const take = () =>
        db.transaction(async (tx) => {
          const { left } = await tx.get('stock', 's');
          await sleepFor(10);
          if (left) await tx.update('stock', 's', (row) => ({ left: row.left - 1 }));
          return left > 0;
        });
      const r = await clock.until(Promise.all([take(), take()]));
      assert.deepEqual([r.value, db.rows('stock')[0].left], [[true, false], 0]);
    }),
  );
  it(
    'rolls back the open transaction of a process that dies, and lets the next one in',
    inWorld(async ({ process, db }, clock) => {
      const p = await process();
      const dying = p.db.transaction(async (tx) => {
        await tx.insert('orders', { id: 'o1' });
        await sleepFor(1000);
      });
      const next = db.transaction((tx) => tx.insert('orders', { id: 'o2' }));
      await clock.advance(10);
      p.kill();
      assert.equal((await clock.until(next)).value.id, 'o2');
      assert.equal((await clock.until(dying)).stuck, true);
      assert.deepEqual(db.rows('orders'), [{ id: 'o2' }]);
    }),
  );
  it(
    'says so when a transaction is opened inside another',
    inWorld(async ({ db }) => {
      await assert.rejects(db.transaction(() => db.transaction(() => {})), { code: 'NESTED' });
    }),
  );
});

describe('the network', () => {
  it(
    'rejects on an error status, a service that is down and an unknown one',
    inWorld(async ({ net }) => {
      net.register('stock', async (req) => (req.path === '/x' ? { status: 404, body: 'no x' } : { body: { left: 3 } }));
      assert.deepEqual((await net.request('stock', { path: '/a' })).body, { left: 3 });
      await assert.rejects(net.request('stock', { path: '/x' }), { status: 404, body: 'no x' });
      net.failNext('stock');
      await assert.rejects(net.request('stock'), { status: 503 });
      net.down('stock');
      await assert.rejects(net.request('stock'), { code: 'ECONNREFUSED' });
      await assert.rejects(net.request('nobody'), { code: 'ENOTFOUND' });
      assert.equal(net.handled('stock'), 2);
    }),
  );
  it(
    'a caller that gives up does not stop the work; a lost reply and a duplicate are seen by the service',
    inWorld(async ({ net }, clock) => {
      let charged = 0;
      net.register('pay', async () => ({ body: ++charged }));
      net.latency('pay', 5000);
      const r = await clock.until(net.request('pay', {}, { signal: AbortSignal.timeout(1000) }));
      assert.deepEqual([r.error.name, r.elapsed, charged], ['TimeoutError', 1000, 0]);
      await clock.run();
      assert.equal(charged, 1);
      net.heal('pay');
      net.dropReplies('pay');
      assert.equal((await clock.until(net.request('pay'))).stuck, true);
      assert.equal(charged, 2);
      net.duplicate('pay');
      assert.equal((await net.request('pay')).body, 3);
      await clock.settle();
      assert.equal(charged, 4);
    }),
  );
  it(
    'does not carry the AsyncLocalStorage context to the other service',
    inWorld(async ({ net, rabbit, kafka }, clock) => {
      const als = new AsyncLocalStorage();
      const seen = [];
      net.register('b', async () => void seen.push(['http', als.getStore()]));
      const ch = await (await rabbit.connect()).createChannel();
      await ch.assertQueue('q');
      await ch.consume('q', async () => void seen.push(['rabbit', als.getStore()]), { noAck: true });
      const c = kafka.consumer({ groupId: 'g' });
      await c.connect();
      await c.subscribe({ topic: 't', fromBeginning: true });
      await c.run({ eachMessage: async () => void seen.push(['kafka', als.getStore()]) });
      const p = kafka.producer();
      await p.connect();
      const sent = als.run('id-1', async () => {
        await net.request('b');
        ch.sendToQueue('q', json(1));
        await p.send({ topic: 't', messages: [{ value: '1' }] });
      });
      await clock.until(sent);
      await clock.run();
      assert.deepEqual(seen.sort(), [['http', undefined], ['kafka', undefined], ['rabbit', undefined]]);
    }),
  );
});

describe('the RabbitMQ model', () => {
  const open = async (w) => (await w.rabbit.connect()).createChannel();

  it('matches topic patterns', () => {
    const cases = [
      ['order.*', 'order.placed', true],
      ['order.*', 'order.placed.eu', false],
      ['order.#', 'order', true],
      ['order.#', 'order.placed.eu', true],
      ['#', 'anything.at.all', true],
      ['*.placed', 'order.placed', true],
      ['order.placed', 'order.paid', false],
      ['#.eu', 'order.placed.eu', true],
    ];
    for (const [pattern, key, want] of cases) assert.equal(topicMatches(pattern, key), want, `${pattern} / ${key}`);
  });
  it(
    'routes by exchange type, once per queue, and drops what no queue wants',
    inWorld(async (w, clock) => {
      const ch = await open(w);
      await ch.assertExchange('x', 'topic');
      for (const q of ['mail', 'audit']) await ch.assertQueue(q);
      await ch.bindQueue('mail', 'x', 'order.*');
      await ch.bindQueue('mail', 'x', 'order.placed');
      await ch.bindQueue('audit', 'x', '#');
      const returned = [];
      ch.on('return', (m) => returned.push(m.fields.routingKey));
      ch.publish('x', 'order.placed', json(1));
      ch.publish('x', 'user.created', json(2));
      ch.publish('', 'mail', json(3));
      ch.publish('', 'nobody', json(4), { mandatory: true });
      await clock.run();
      assert.deepEqual([w.rabbit.queue('mail').ready, w.rabbit.queue('audit').ready, returned], [[1, 3], [1, 2], ['nobody']]);
      assert.throws(() => ch.publish('nope', 'k', json(1)), { code: 404 });
      assert.throws(() => ch.publish('x', 'k', '{}'), /not a buffer/);
      await assert.rejects(ch.assertQueue('mail', { deadLetterExchange: 'dead' }), { code: 406 });
    }),
  );
  it(
    'shares a queue between consumers in turn, and prefetch keeps work for whoever is free',
    inWorld(async (w, clock) => {
      const run = async (queue, prefetch) => {
        const done = { fast: 0, slow: 0 };
        for (const [name, ms] of Object.entries({ slow: 1000, fast: 10 })) {
          const ch = await open(w);
          await ch.assertQueue(queue);
          await ch.prefetch(prefetch);
          let mine = Promise.resolve();
          await ch.consume(queue, (m) => {
            // One at a time inside the worker, as with CPU work.
            mine = mine.then(() => sleepFor(ms)).then(() => (done[name]++, ch.ack(m)));
          });
        }
        const ch = await open(w);
        for (let i = 0; i < 10; i++) ch.sendToQueue(queue, json(i));
        const { elapsed } = await clock.run();
        return { ...done, elapsed };
      };
      assert.deepEqual(await run('none', 0), { fast: 5, slow: 5, elapsed: 5002 });
      const fair = await run('fair', 1);
      assert.deepEqual([fair.fast, fair.slow], [9, 1]);
      assert.ok(fair.elapsed < 1100);
    }),
  );
  it(
    'gives an unacked message to another consumer when the process dies, marked redelivered and in its old place',
    inWorld(async (w, clock) => {
      const a = await w.process();
      await a.channel.assertQueue('jobs');
      await a.channel.consume('jobs', () => {});
      for (const n of [1, 2, 3]) a.channel.sendToQueue('jobs', json(n));
      await clock.run();
      assert.deepEqual(w.rabbit.queue('jobs').unacked, [1, 2, 3]);
      a.kill();
      const got = [];
      const ch = await open(w);
      await ch.consume('jobs', (m) => (got.push([body(m), m.fields.redelivered]), ch.ack(m)));
      ch.sendToQueue('jobs', json(4));
      await clock.run();
      assert.deepEqual(got, [[1, true], [2, true], [3, true], [4, false]]);
      assert.deepEqual([w.rabbit.queue('jobs').ready, w.rabbit.queue('jobs').unacked], [[], []]);
    }),
  );
  it(
    'loses a message delivered with noAck when the consumer dies',
    inWorld(async (w, clock) => {
      const a = await w.process();
      await a.channel.assertQueue('jobs');
      await a.channel.consume('jobs', () => sleepFor(1000), { noAck: true });
      a.channel.sendToQueue('jobs', json(1));
      await clock.advance(10);
      a.kill();
      await clock.run();
      assert.deepEqual([w.rabbit.queue('jobs').ready, w.rabbit.queue('jobs').unacked], [[], []]);
    }),
  );
  it(
    'dead-letters a rejected message with x-death; nack with requeue goes round for ever',
    inWorld(async (w, clock) => {
      const ch = await open(w);
      await ch.assertExchange('dead', 'fanout');
      await ch.assertQueue('graveyard');
      await ch.bindQueue('graveyard', 'dead');
      await ch.assertQueue('jobs', { deadLetterExchange: 'dead' });
      const { consumerTag } = await ch.consume('jobs', (m) => ch.nack(m, false, false));
      ch.sendToQueue('jobs', json({ bad: 1 }));
      await clock.run();
      const [dead] = w.rabbit.queue('graveyard').messages;
      assert.deepEqual([dead.body, dead.fields.routingKey], [{ bad: 1 }, 'jobs']);
      const [death] = dead.properties.headers['x-death'];
      assert.deepEqual([death.count, death.reason, death.queue], [1, 'rejected', 'jobs']);
      await ch.cancel(consumerTag);
      await ch.consume('jobs', (m) => ch.nack(m));
      ch.sendToQueue('jobs', json(2));
      assert.equal((await clock.run({ maxTimers: 200 })).idle, false);
    }),
  );
  it(
    'counts returns on a queue with x-delivery-limit, then dead-letters (limit 2: three deliveries)',
    inWorld(async (w, clock) => {
      const ch = await open(w);
      await ch.assertExchange('dead', 'direct');
      await ch.assertQueue('graveyard');
      await ch.bindQueue('graveyard', 'dead', 'jobs');
      await ch.assertQueue('jobs', { deadLetterExchange: 'dead', arguments: { 'x-queue-type': 'quorum', 'x-delivery-limit': 2 } });
      const counts = [];
      await ch.consume('jobs', (m) => (counts.push(m.properties.headers['x-delivery-count'] ?? 0), ch.nack(m)));
      ch.sendToQueue('jobs', json(1));
      assert.equal((await clock.run()).idle, true);
      assert.deepEqual(counts, [0, 1, 2]);
      assert.equal(w.rabbit.queue('graveyard').messages[0].properties.headers['x-death'][0].reason, 'delivery_limit');
    }),
  );
  it(
    'expires messages at the head only, and a TTL queue that dead-letters back is a delayed retry',
    inWorld(async (w, clock) => {
      const ch = await open(w);
      await ch.assertQueue('wait', { messageTtl: 5000, deadLetterExchange: '', deadLetterRoutingKey: 'jobs' });
      await ch.assertQueue('jobs', { deadLetterExchange: '', deadLetterRoutingKey: 'wait' });
      const seen = [];
      const t0 = Date.now();
      await ch.consume('jobs', (m) => {
        const deaths = m.properties.headers['x-death'] ?? [];
        seen.push([Date.now() - t0, deaths.find((d) => d.queue === 'jobs')?.count ?? 0]);
        if (seen.length < 3) ch.nack(m, false, false);
        else ch.ack(m);
      });
      ch.sendToQueue('jobs', json(1));
      await clock.run();
      assert.deepEqual(seen, [[1, 0], [5002, 1], [10003, 2]]);
      await ch.assertQueue('line');
      ch.sendToQueue('line', json('slow'), { expiration: '9000' });
      ch.sendToQueue('line', json('quick'), { expiration: '10' });
      await clock.advance(1000);
      assert.equal(w.rabbit.queue('line').ready.length, 2);
      await clock.run();
      assert.equal(w.rabbit.queue('line').ready.length, 0);
    }),
  );
  it(
    'closes the channel on a second ack, and a handler that throws takes its consumer down',
    inWorld(async (w, clock) => {
      const ch = await open(w);
      await ch.assertQueue('jobs');
      await ch.consume('jobs', async (m) => {
        ch.ack(m);
        ch.ack(m);
      });
      ch.sendToQueue('jobs', json(1));
      await clock.run();
      assert.match(w.rabbit.crashes[0].message, /unknown delivery tag/);
      assert.equal(w.rabbit.queue('jobs').consumers, 0);
      assert.throws(() => ch.sendToQueue('jobs', json(2)), /Channel closed/);
    }),
  );
  it(
    'confirms what arrived and rejects what was lost; a plain channel never hears of it',
    inWorld(async (w, clock) => {
      const conn = await w.rabbit.connect();
      const plain = await conn.createChannel();
      const sure = await conn.createConfirmChannel();
      await plain.assertQueue('q');
      w.rabbit.loseNext(2);
      assert.equal(plain.sendToQueue('q', json(1)), true);
      sure.sendToQueue('q', json(2));
      assert.equal((await clock.until(sure.waitForConfirms())).error.code, 'NACKED');
      sure.sendToQueue('q', json(3));
      assert.equal((await clock.until(sure.waitForConfirms())).error, undefined);
      assert.deepEqual(w.rabbit.queue('q').ready, [3]);
    }),
  );
  it(
    'keeps only durable queues and persistent messages over a restart',
    inWorld(async (w, clock) => {
      const ch = await open(w);
      await ch.assertQueue('kept');
      await ch.assertQueue('gone', { durable: false });
      ch.sendToQueue('kept', json(1), { persistent: true });
      ch.sendToQueue('kept', json(2));
      ch.sendToQueue('gone', json(3), { persistent: true });
      await clock.run();
      w.rabbit.restart();
      assert.deepEqual([w.rabbit.queue('kept').ready, w.rabbit.queue('gone')], [[1], null]);
    }),
  );
});

describe('the Kafka model', () => {
  /** A consumer in its own process that records what it handles. */
  async function member(w, { groupId = 'g', topic = 't', sessionTimeout, handle = async () => {}, ...run } = {}) {
    const p = await w.process();
    const seen = [];
    const consumer = p.kafka.consumer({ groupId, sessionTimeout });
    await consumer.connect();
    await consumer.subscribe({ topic, fromBeginning: true });
    await consumer.run({
      ...run,
      eachMessage: async (e) => {
        seen.push(body(e.message));
        await handle(e, consumer);
      },
    });
    return { ...p, consumer, seen };
  }
  const values = (...list) => list.map((value) => ({ value }));

  it('hashes keys as Kafka does', () => {
    // Test vectors from the Java client's and kafkajs's murmur2 tests.
    assert.equal(murmur2(Buffer.from('0')), 971027396);
    assert.equal(murmur2(Buffer.from('1')), -1993445489);
    assert.equal(murmur2(Buffer.from('128')), -326012175);
    assert.equal(partitionFor('order-1', 3), partitionFor('order-1', 3));
  });
  it(
    'keeps order inside a partition and puts one key in one partition',
    inWorld(async (w, clock) => {
      w.kafka.createTopic('t', 3);
      const m = await member(w, { handle: () => sleepFor(5), partitionsConsumedConcurrently: 3 });
      const events = Array.from({ length: 30 }, (_, i) => ({ key: `o${i % 5}`, value: { key: `o${i % 5}`, n: i } }));
      w.kafka.put('t', ...events);
      await clock.run();
      assert.equal(m.seen.length, 30);
      for (let k = 0; k < 5; k++) {
        const mine = m.seen.filter((e) => e.key === `o${k}`).map((e) => e.n);
        assert.deepEqual(mine, [...mine].sort((a, b) => a - b));
        assert.equal(new Set(w.kafka.messages('t').filter((e) => e.key === `o${k}`).map((e) => e.partition)).size, 1);
      }
      w.kafka.put('t', ...values(1, 2, 3));
      assert.equal(new Set(w.kafka.messages('t').slice(30).map((e) => e.partition)).size, 3);
    }),
  );
  it(
    'gives each partition to one member; more members than partitions leaves some idle; groups are independent',
    inWorld(async (w, clock) => {
      w.kafka.createTopic('t', 3);
      const members = [];
      for (let i = 0; i < 4; i++) members.push(await member(w));
      const other = await member(w, { groupId: 'other' });
      await clock.run();
      assert.deepEqual(w.kafka.assignment('g').map((a) => a.length), [1, 1, 1, 0]);
      w.kafka.put('t', ...values(1, 2, 3, 4, 5, 6));
      await clock.run();
      assert.deepEqual(members.flatMap((m) => m.seen).sort(), [1, 2, 3, 4, 5, 6]);
      assert.deepEqual([members[3].seen, [...other.seen].sort()], [[], [1, 2, 3, 4, 5, 6]]);
    }),
  );
  it(
    'delivers a batch again when the consumer dies before the commit, after the session timeout',
    inWorld(async (w, clock) => {
      const a = await member(w, { handle: async ({ message }) => body(message) === 3 && (await new Promise(() => {})) });
      const b = await member(w, { groupId: 'g' });
      w.kafka.createTopic('t', 1);
      await clock.run();
      w.kafka.put('t', ...values(1, 2, 3, 4, 5));
      await clock.advance(100);
      const [busy, idle] = a.seen.length ? [a, b] : [b, a];
      assert.deepEqual([busy.seen, idle.seen, w.kafka.committed('g', 't')], [[1, 2, 3], [], [undefined]]);
      a.kill();
      await clock.advance(29_000);
      assert.deepEqual(b.seen, []);
      await clock.run();
      assert.deepEqual([b.seen, w.kafka.committed('g', 't')], [[1, 2, 3, 4, 5], [5]]);
    }),
  );
  it(
    'keeps committed offsets over a restart, and a clean stop finishes and commits first',
    inWorld(async (w, clock) => {
      const a = await member(w, { handle: () => sleepFor(100) });
      w.kafka.put('t', ...values(1, 2, 3));
      await clock.advance(150);
      await clock.until(a.consumer.disconnect());
      assert.deepEqual([a.seen, w.kafka.committed('g', 't')], [[1, 2], [2]]);
      const b = await member(w);
      await clock.run();
      assert.deepEqual(b.seen, [3]);
    }),
  );
  it(
    'starts a new group at the end unless fromBeginning, and seek replays',
    inWorld(async (w, clock) => {
      w.kafka.put('t', ...values(1, 2));
      const seen = [];
      const c = w.kafka.consumer({ groupId: 'late' });
      await c.connect();
      await c.subscribe({ topic: 't' });
      await c.run({ eachMessage: async ({ message }) => void seen.push(body(message)) });
      await clock.run();
      w.kafka.put('t', ...values(3));
      await clock.run();
      assert.deepEqual(seen, [3]);
      c.seek({ topic: 't', partition: 0, offset: '0' });
      await clock.run();
      assert.deepEqual(seen, [3, 1, 2, 3]);
    }),
  );
  it(
    'retries a failing message with backoff and holds up its partition, not the others',
    inWorld(async (w, clock) => {
      w.kafka.createTopic('t', 2);
      const a = await member(w, {
        partitionsConsumedConcurrently: 2,
        handle: async ({ message }) => {
          if (body(message) === 'bad') throw new Error('cannot read this');
        },
      });
      w.kafka.put('t', { partition: 0, value: '"ok"' }, { partition: 0, value: '"bad"' }, { partition: 0, value: '"behind"' }, { partition: 1, value: '"free"' });
      await clock.advance(5000);
      assert.ok(a.seen.filter((v) => v === 'bad').length >= 3);
      assert.ok(a.seen.includes('free') && !a.seen.includes('behind'));
      assert.deepEqual(w.kafka.committed('g', 't'), [1, 1]);
      a.kill();
    }),
  );
  it(
    'throws out a member that is silent for the session timeout; heartbeat() prevents it',
    inWorld(async (w, clock) => {
      const slow = async (beats) => {
        const groupId = `slow-${beats}`;
        const handle = async ({ heartbeat }) => {
          for (let i = 0; i < 5; i++) {
            await sleepFor(10_000);
            if (beats) await heartbeat();
          }
        };
        const topic = `t-${beats}`;
        w.kafka.put(topic, { value: '"long job"' });
        const members = [await member(w, { groupId, topic, handle }), await member(w, { groupId, topic, handle })];
        await clock.run({ maxMs: 300_000 });
        members.forEach((m) => m.kill());
        await clock.run({ maxMs: 300_000 });
        return members.flatMap((m) => m.seen).length;
      };
      assert.equal(await slow(true), 1);
      assert.ok((await slow(false)) > 1);
    }),
  );
  it(
    'refuses a commit from a member that was thrown out',
    inWorld(async (w, clock) => {
      const failures = [];
      const a = await member(w, {
        autoCommit: false,
        sessionTimeout: 1000,
        handle: async ({ topic, partition }, consumer) => {
          await sleepFor(5000);
          await consumer.commitOffsets([{ topic, partition, offset: '1' }]).catch((e) => failures.push(e.type));
        },
      });
      w.kafka.put('t', { value: 1 });
      await clock.advance(5500);
      assert.deepEqual([failures, w.kafka.committed('g', 't')], [['UNKNOWN_MEMBER_ID'], [undefined]]);
      a.kill();
    }),
  );
  it(
    'has the offsets that lag is made of, and producers that must connect',
    inWorld(async (w, clock) => {
      w.kafka.createTopic('t', 2);
      const a = await member(w);
      w.kafka.put('t', { partition: 0, value: 1 }, { partition: 0, value: 2 });
      await clock.run();
      await clock.until(a.consumer.disconnect());
      w.kafka.put('t', { partition: 0, value: 3 });
      const admin = w.kafka.admin();
      const ends = await admin.fetchTopicOffsets('t');
      const [{ partitions }] = await admin.fetchOffsets({ groupId: 'g', topics: ['t'] });
      assert.deepEqual([ends.map((e) => e.offset), partitions.map((p) => p.offset)], [['3', '0'], ['2', '-1']]);
      const p = w.kafka.producer();
      await assert.rejects(p.send({ topic: 't', messages: [{ value: 'x' }] }), /disconnected/);
      await p.connect();
      await assert.rejects(p.send({ topic: 't', messages: [{ value: { not: 'text' } }] }), TypeError);
      w.kafka.down();
      await assert.rejects(p.send({ topic: 't', messages: [{ value: 'x' }] }), { retriable: true });
    }),
  );
});

describe('the harness in the Node helper', () => {
  let helper;
  before(async () => {
    const pin = JSON.parse(readFileSync(join(repo, 'plugins', 'runtime-node.json'), 'utf8'));
    const platform = `${process.platform}-${process.arch}`;
    const pinned = join(repo, '.cache', 'playground-packs', `node-v${pin.version}-${platform}`, pin.builds[platform].binary);
    helper = await startHelper({ node: existsSync(pinned) ? pinned : process.execPath, roots: [root] });
  });
  after(() => helper.stop());
  const run = (code, checks) =>
    helper.run({
      root,
      content: root,
      harness: 'harness/index.mjs',
      timeoutMs: 12_000,
      memoryMb: 256,
      step: { id: 's', key: 'l/s', title: 's', check: { type: 'script' }, starter: '', solution: '', checks, extra: {} },
      code,
    });

  it('waits an hour of virtual time in no real time', async () => {
    const t0 = performance.now();
    const r = await run(
      `export const wait = () => new Promise((r) => setTimeout(() => r('done'), 3_000_000));`,
      `export default async (ctx, t) => { const m = await ctx.load(['wait']); const r = await ctx.until(m.wait()); t.equal([r.value, r.elapsed], ['done', 3000000], 'waited'); };`,
    );
    assert.equal(r.passed, true, JSON.stringify(r.checks));
    assert.ok(performance.now() - t0 < 5000);
  });
  it('turns a syntax error, a missing export, a stuck promise and a background rejection into red lines', async () => {
    const load = `export default async (ctx, t) => { const m = await ctx.load(['go']); if (!m) return; const r = await ctx.until(m.go()); ctx.finished(t, r, 'It finishes'); };`;
    const first = async (code) => (await run(code, load)).checks.find((c) => !c.ok);
    assert.match((await first('export const go = (;')).message, /syntax error/);
    assert.match((await first('export const other = 1;')).message, /Keep `export` on `go`/);
    assert.match((await first('export const go = () => new Promise(() => {});')).message, /never finished/);
    assert.match((await first(`export const go = async () => { throw new Error('no'); };`)).message, /It rejected: no \(your code, line 1\)/);
    assert.match((await first(`export const go = async () => { Promise.reject(new Error('lost')); };`)).message, /nothing caught it: lost/);
  });
});
