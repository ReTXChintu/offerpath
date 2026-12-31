// A small in-process model of a RabbitMQ broker, for the Microservices plugin.
// The client side is shaped like `amqplib` (promise API), so what a lesson
// teaches is what the learner types at work:
//
//   const channel = await connection.createChannel();       // or createConfirmChannel()
//   await channel.assertExchange('orders', 'topic', { durable: true });
//   await channel.assertQueue('emails', { durable: true, deadLetterExchange: 'orders.dead' });
//   await channel.bindQueue('emails', 'orders', 'order.*');
//   channel.publish('orders', 'order.placed', Buffer.from(json), { persistent: true });
//   await channel.prefetch(10);
//   await channel.consume('emails', async (msg) => { …; channel.ack(msg); });
//
// Modelled: direct, topic, fanout and the default exchange; competing
// consumers in turn; prefetch per consumer; ack, nack, reject; redelivery (in
// the old place in the queue, `fields.redelivered`) after a nack or when a
// connection dies; TTLs that expire at the head of the queue; dead-lettering
// with `x-death`; `x-delivery-limit` on quorum queues; publisher confirms;
// `mandatory`; a restart that keeps only durable queues and persistent messages.
//
// Where it simplifies: one node and no disk, so no replication; a delivery
// takes 1 ms of virtual time; publishing to an exchange that doesn't exist
// throws at once (the real channel closes a moment later); no headers
// exchanges, priorities, streams, vhosts, flow control or acknowledgement
// timeout; a handler that throws is treated as the crash it would be in Node.
import { EventEmitter } from 'node:events';

import { createHooks, neutral, never } from './shared.mjs';

const HOP_MS = 1;

export class AmqpError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'AmqpError';
    this.code = code;
  }
}

/** `order.*` and `audit.#` against a routing key. */
export function topicMatches(pattern, key) {
  const match = (p, k) => {
    if (!p.length) return !k.length;
    if (p[0] === '#') return match(p.slice(1), k) || (k.length > 0 && match(p, k.slice(1)));
    return k.length > 0 && (p[0] === '*' || p[0] === k[0]) && match(p.slice(1), k.slice(1));
  };
  return match(pattern.split('.'), key.split('.'));
}

export function createRabbit(clock) {
  const outside = neutral();
  const hooks = createHooks();
  const exchanges = new Map([['', { name: '', type: 'direct', durable: true, bindings: [] }]]);
  const queues = new Map();
  const connections = new Set();
  const crashes = [];
  let seq = 0;
  let lost = 0;

  const needQueue = (name) => {
    const q = queues.get(name);
    if (!q) throw new AmqpError(`NOT_FOUND - no queue '${name}' in vhost '/'`, 404);
    return q;
  };
  const needExchange = (name) => {
    const x = exchanges.get(name);
    if (!x) throw new AmqpError(`NOT_FOUND - no exchange '${name}' in vhost '/'`, 404);
    return x;
  };
  const accepts = { direct: (p, k) => p === k, fanout: () => true, topic: topicMatches };
  const route = (exchange, key) => {
    if (exchange.name === '') return queues.has(key) ? [queues.get(key)] : [];
    const names = exchange.bindings.filter((b) => accepts[exchange.type](b.pattern, key)).map((b) => b.queue);
    return [...new Set(names)].map((n) => queues.get(n)).filter(Boolean);
  };

  function enqueue(q, message) {
    const ttls = [q.options.messageTtl, message.properties.expiration].filter((v) => v !== undefined).map(Number);
    const m = { ...message, seq: ++seq, redelivered: false, returns: 0, expiresAt: ttls.length ? clock.now() + Math.min(...ttls) : null };
    q.ready.push(m);
    if (m.expiresAt !== null) clock.setTimeout(() => expire(q), m.expiresAt - clock.now());
    pump(q);
  }
  /** Only the head can expire: a message with a short TTL waits behind one with a long TTL. */
  function expire(q) {
    while (q.ready.length && q.ready[0].expiresAt !== null && q.ready[0].expiresAt <= clock.now()) deadLetter(q, q.ready.shift(), 'expired');
  }
  function deadLetter(q, m, reason) {
    const target = q.options.deadLetterExchange;
    if (target === undefined || !exchanges.has(target)) return;
    const headers = { ...m.properties.headers };
    const deaths = (headers['x-death'] ?? []).map((d) => ({ ...d }));
    const at = deaths.findIndex((d) => d.queue === q.name && d.reason === reason);
    const entry = at >= 0 ? deaths.splice(at, 1)[0] : { count: 0, reason, queue: q.name, exchange: m.fields.exchange, 'routing-keys': [m.fields.routingKey] };
    entry.count += 1;
    headers['x-death'] = [entry, ...deaths];
    headers['x-first-death-queue'] ??= q.name;
    headers['x-first-death-reason'] ??= reason;
    const { expiration: _, ...properties } = m.properties;
    const routingKey = q.options.deadLetterRoutingKey ?? m.fields.routingKey;
    for (const to of route(exchanges.get(target), routingKey))
      enqueue(to, { content: m.content, fields: { exchange: target, routingKey }, properties: { ...properties, headers } });
  }
  function requeue(q, m) {
    m.redelivered = true;
    m.returns += 1;
    const limit = q.options.arguments?.['x-delivery-limit'];
    if (limit !== undefined && m.returns > limit) return deadLetter(q, m, 'delivery_limit');
    const at = q.ready.findIndex((other) => other.seq > m.seq);
    q.ready.splice(at < 0 ? q.ready.length : at, 0, m);
    pump(q);
  }

  /** Hands ready messages to consumers with room, in turn, one hop later. */
  function pump(q) {
    if (q.pumping) return;
    q.pumping = true;
    clock.setTimeout(() => {
      q.pumping = false;
      expire(q);
      const calls = [];
      while (q.ready.length) {
        const free = q.consumers.findIndex((c) => c.noAck || !c.prefetch || c.unacked < c.prefetch);
        if (free < 0) break;
        // The one just served goes to the back of the line.
        const [consumer] = q.consumers.splice(free, 1);
        q.consumers.push(consumer);
        calls.push(deliver(q, consumer, q.ready.shift()));
      }
      // Only now the handlers run: one that puts its message back must not be served again in this round.
      for (const call of calls) call();
    }, HOP_MS);
  }
  function deliver(q, consumer, m) {
    const { channel } = consumer;
    const deliveryTag = ++channel.lastTag;
    if (!consumer.noAck) {
      consumer.unacked += 1;
      channel.unacked.set(deliveryTag, { q, m, consumer });
    }
    const headers = { ...m.properties.headers };
    if (q.options.arguments?.['x-delivery-limit'] !== undefined && m.returns) headers['x-delivery-count'] = m.returns;
    const message = {
      content: Buffer.from(m.content),
      fields: { ...m.fields, deliveryTag, redelivered: m.redelivered, consumerTag: consumer.tag },
      properties: { ...m.properties, headers },
    };
    q.delivered += 1;
    return () =>
      outside(async () => consumer.onMessage(message)).catch((error) => {
        if (channel.connection.dead) return;
        crashes.push(error);
        channel.connection.drop();
      });
  }

  function createChannelOn(connection, confirms) {
    const events = new EventEmitter();
    const channel = { connection, open: true, lastTag: 0, unacked: new Map() };
    let prefetch = 0;
    let tags = 0;
    let unconfirmed = [];
    connection.channels.add(channel);

    channel.shut = () => {
      if (!channel.open) return;
      channel.open = false;
      connection.channels.delete(channel);
      for (const q of queues.values()) q.consumers = q.consumers.filter((c) => c.channel !== channel);
      const back = [...channel.unacked.values()];
      channel.unacked.clear();
      for (const { q, m } of back) requeue(q, m);
    };
    const usable = () => {
      if (!channel.open) throw new AmqpError('Channel closed', 'CLOSED');
    };
    /** An awaited call: a dead process never hears back. */
    const call =
      (run) =>
      async (...args) => {
        await null;
        if (connection.dead) return never();
        usable();
        return run(...args);
      };
    /** What was delivered under a tag (or every tag up to it), taken off the unacked list. */
    const take = (msg, upTo) => {
      usable();
      const tag = msg?.fields?.deliveryTag;
      if (!channel.unacked.has(tag)) {
        channel.shut();
        throw new AmqpError(`PRECONDITION_FAILED - unknown delivery tag ${tag} (was this message already acked, or delivered with noAck?)`, 406);
      }
      const chosen = [...channel.unacked.keys()].filter((t) => t === tag || (upTo && t < tag));
      return chosen.map((t) => {
        const d = channel.unacked.get(t);
        channel.unacked.delete(t);
        d.consumer.unacked -= 1;
        return d;
      });
    };
    const answer = (msg, upTo, then) => {
      if (connection.dead) return;
      for (const d of take(msg, upTo)) {
        then(d);
        pump(d.q);
      }
    };

    return Object.assign(events, {
      assertExchange: call((name, type, options = {}) => {
        if (!accepts[type]) throw new AmqpError(`COMMAND_INVALID - unknown exchange type '${type}' (this model has direct, topic and fanout)`, 503);
        const existing = exchanges.get(name);
        if (existing && existing.type !== type)
          throw new AmqpError(`PRECONDITION_FAILED - inequivalent arg 'type' for exchange '${name}': received '${type}' but current is '${existing.type}'`, 406);
        if (!existing) exchanges.set(name, { name, type, durable: options.durable !== false, bindings: [] });
        return { exchange: name };
      }),
      assertQueue: call((name, options = {}) => {
        const queueName = name || `amq.gen-${++seq}`;
        const { arguments: args = {}, ...rest } = options;
        const wanted = {
          durable: rest.durable !== false,
          messageTtl: rest.messageTtl ?? args['x-message-ttl'],
          deadLetterExchange: rest.deadLetterExchange ?? args['x-dead-letter-exchange'],
          deadLetterRoutingKey: rest.deadLetterRoutingKey ?? args['x-dead-letter-routing-key'],
          arguments: args,
        };
        const existing = queues.get(queueName);
        if (existing && JSON.stringify(existing.options) !== JSON.stringify(wanted))
          throw new AmqpError(`PRECONDITION_FAILED - inequivalent arg for queue '${queueName}': it exists with other options`, 406);
        if (!existing) queues.set(queueName, { name: queueName, options: wanted, ready: [], consumers: [], delivered: 0, pumping: false });
        const q = queues.get(queueName);
        return { queue: queueName, messageCount: q.ready.length, consumerCount: q.consumers.length };
      }),
      bindQueue: call((queue, exchange, pattern = '') => {
        needQueue(queue);
        const { bindings } = needExchange(exchange);
        if (!bindings.some((b) => b.queue === queue && b.pattern === pattern)) bindings.push({ queue, pattern });
        return {};
      }),
      prefetch: call((count) => {
        prefetch = Number(count) || 0;
        return {};
      }),
      /** Not awaited, as in amqplib: true means "written to the socket", not "the broker has it". */
      publish(exchange, routingKey, content, options = {}, confirmed) {
        if (!Buffer.isBuffer(content)) throw new TypeError('content is not a buffer');
        if (connection.dead) return true;
        usable();
        const x = needExchange(exchange);
        const { mandatory, persistent, headers = {}, ...properties } = options;
        const message = { content, fields: { exchange, routingKey }, properties: { ...properties, headers, deliveryMode: persistent ? 2 : 1 } };
        const arrived = lost === 0;
        if (!arrived) lost -= 1;
        else {
          const targets = route(x, routingKey);
          for (const q of targets) enqueue(q, message);
          if (!targets.length && mandatory)
            clock.setTimeout(() => events.emit('return', { ...message, fields: { ...message.fields, replyCode: 312, replyText: 'NO_ROUTE' } }), 0);
        }
        if (confirms) {
          const confirm = new Promise((resolve, reject) =>
            clock.setTimeout(() => (arrived ? resolve() : reject(new AmqpError('message nacked', 'NACKED'))), HOP_MS),
          );
          confirm.catch(() => {});
          if (confirmed) confirm.then(() => confirmed(null), confirmed);
          unconfirmed.push(confirm);
        }
        hooks.fire('afterPublish', { exchange, routingKey });
        return true;
      },
      sendToQueue(queue, content, options, confirmed) {
        return this.publish('', queue, content, options, confirmed);
      },
      ...(confirms && {
        /** Resolves when the broker has everything published so far; rejects if it lost one. */
        waitForConfirms: call(async () => {
          const waiting = unconfirmed;
          unconfirmed = [];
          await Promise.all(waiting);
          if (connection.dead) return never();
        }),
      }),
      consume: call((queue, onMessage, options = {}) => {
        if (typeof onMessage !== 'function') throw new TypeError('consume needs a function to call with each message');
        const q = needQueue(queue);
        const tag = options.consumerTag ?? `amq.ctag-${++tags}`;
        q.consumers.push({ tag, channel, onMessage, noAck: !!options.noAck, prefetch, unacked: 0 });
        pump(q);
        return { consumerTag: tag };
      }),
      cancel: call((tag) => {
        for (const q of queues.values()) q.consumers = q.consumers.filter((c) => c.channel !== channel || c.tag !== tag);
        return {};
      }),
      ack: (msg, allUpTo = false) => answer(msg, allUpTo, () => {}),
      nack: (msg, allUpTo = false, putBack = true) =>
        answer(msg, allUpTo, ({ q, m }) => (putBack ? requeue(q, m) : deadLetter(q, m, 'rejected'))),
      reject: (msg, putBack = true) => answer(msg, false, ({ q, m }) => (putBack ? requeue(q, m) : deadLetter(q, m, 'rejected'))),
      close: call(() => channel.shut()),
    });
  }

  async function connect() {
    const connection = { dead: false, channels: new Set() };
    connections.add(connection);
    /** The connection is gone: what was not acked goes back to its queue at once. */
    connection.drop = () => {
      for (const c of [...connection.channels]) c.shut();
      connections.delete(connection);
    };
    const create = (confirms) => async () => (connection.dead ? never() : createChannelOn(connection, confirms));
    return {
      createChannel: create(false),
      createConfirmChannel: create(true),
      close: async () => connection.drop(),
      kill() {
        connection.dead = true;
        connection.drop();
      },
    };
  }

  const text = (m) => {
    const s = m.content.toString();
    try {
      return JSON.parse(s);
    } catch {
      return s;
    }
  };
  return {
    connect,
    once: hooks.once,
    /** What sits in a queue: `{ ready, unacked, consumers, delivered }`; `ready` has the messages, parsed. */
    queue(name) {
      const q = queues.get(name);
      if (!q) return null;
      const unacked = [...connections].flatMap((c) => [...c.channels]).flatMap((c) => [...c.unacked.values()]).filter((d) => d.q === q);
      return { ready: q.ready.map(text), unacked: unacked.map((d) => text(d.m)), consumers: q.consumers.length, delivered: q.delivered, messages: q.ready.map((m) => ({ ...m, body: text(m) })), options: q.options };
    },
    queueNames: () => [...queues.keys()],
    /** Errors that escaped a message handler (each one also dropped that consumer's connection). */
    crashes,
    /** The next `n` messages published are lost on the way to the broker. */
    loseNext: (n = 1) => void (lost += n),
    /** The broker restarts: connections drop; only durable queues and their persistent messages are still there. */
    restart() {
      for (const c of [...connections]) c.drop();
      for (const [name, q] of queues) {
        if (!q.options.durable) queues.delete(name);
        else q.ready = q.ready.filter((m) => m.properties.deliveryMode === 2);
      }
      for (const [name, x] of exchanges) {
        if (!x.durable) exchanges.delete(name);
        x.bindings = x.bindings.filter((b) => queues.has(b.queue));
      }
    },
  };
}
