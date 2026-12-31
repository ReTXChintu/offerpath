// A small in-process model of a Kafka cluster, for the Microservices plugin.
// The client side is shaped like `kafkajs`:
//
//   const producer = kafka.producer();
//   await producer.connect();
//   await producer.send({ topic: 'orders', messages: [{ key: 'o1', value: json }] });
//   const consumer = kafka.consumer({ groupId: 'billing' });
//   await consumer.connect();
//   await consumer.subscribe({ topic: 'orders', fromBeginning: true });
//   await consumer.run({ eachMessage: async ({ topic, partition, message, heartbeat }) => { … } });
//
// Modelled: append-only partitions, the Java-compatible key hash (murmur2, as
// kafkajs), order only inside a partition, offsets as strings; consumer
// groups, one member per partition, a rebalance when a member joins, leaves,
// dies or stops sending heartbeats for `sessionTimeout`; committed offsets per
// group that survive restarts; auto-commit after each batch and manual commits
// (rejected from a member that was thrown out); a handler that throws, which
// retries the same message with backoff and holds up its partition; seek,
// pause, resume; the admin's offsets, so lag can be computed.
//
// Where it simplifies: one broker, so no replicas, ISR or leader elections and
// `acks` changes nothing; a fetch takes 1 ms of virtual time and returns every
// message of a partition so far as one batch; a rebalance stops the whole
// group (no cooperative rebalancing); no transactions, retention, compaction,
// compression or schema registry; kafkajs gives up after a number of retries
// and restarts the consumer, here the retries simply go on, up to 30 s apart.
import { createHooks, neutral, never } from './shared.mjs';

const HOP_MS = 1;
const SESSION_TIMEOUT_MS = 30_000;
const RETRY = { firstMs: 300, maxMs: 30_000 };

export class KafkaJSError extends Error {
  constructor(message, { type, retriable = false } = {}) {
    super(message);
    this.name = 'KafkaJSError';
    this.type = type;
    this.retriable = retriable;
  }
}

/** Kafka's own hash of a key (murmur2), as the Java client and kafkajs use it. */
export function murmur2(bytes) {
  const M = 0x5bd1e995;
  let h = 0x9747b28c ^ bytes.length;
  let i = 0;
  for (; i + 4 <= bytes.length; i += 4) {
    let k = bytes.readInt32LE(i);
    k = Math.imul(k, M);
    k ^= k >>> 24;
    k = Math.imul(k, M);
    h = Math.imul(h, M) ^ k;
  }
  const rest = bytes.length - i;
  if (rest >= 3) h ^= bytes[i + 2] << 16;
  if (rest >= 2) h ^= bytes[i + 1] << 8;
  if (rest >= 1) {
    h ^= bytes[i];
    h = Math.imul(h, M);
  }
  h ^= h >>> 13;
  h = Math.imul(h, M);
  h ^= h >>> 15;
  return h;
}
export const partitionFor = (key, count) => (murmur2(Buffer.from(key)) & 0x7fffffff) % count;

export function createKafka(clock) {
  const outside = neutral();
  const hooks = createHooks();
  const topics = new Map();
  const groups = new Map();
  const errors = [];
  let order = 0;
  let memberSeq = 0;
  let turn = 0;
  let isDown = false;
  const failures = [];

  const topicOf = (name, partitions = 1) => {
    if (!topics.has(name)) topics.set(name, { name, partitions: Array.from({ length: partitions }, () => []) });
    return topics.get(name);
  };
  const groupOf = (id) => {
    if (!groups.has(id)) groups.set(id, { id, members: [], committed: new Map(), generation: 0, rebalancing: false, again: false });
    return groups.get(id);
  };
  const slot = (topic, partition) => `${topic}:${partition}`;
  const endOf = (topic, partition) => topics.get(topic)?.partitions[partition]?.length ?? 0;
  const bytes = (v) => (v === null || v === undefined ? null : Buffer.isBuffer(v) ? v : Buffer.from(v));

  function append(topic, m) {
    if (m.value === undefined || (m.value !== null && typeof m.value !== 'string' && !Buffer.isBuffer(m.value)))
      throw new TypeError(`A message's value must be a string or a Buffer (or null). Received ${m.value === undefined ? 'undefined' : typeof m.value}`);
    const t = topicOf(topic);
    const key = bytes(m.key);
    const partition = m.partition ?? (key ? partitionFor(key, t.partitions.length) : turn++ % t.partitions.length);
    const log = t.partitions[partition];
    if (!log) throw new KafkaJSError(`Topic ${topic} has no partition ${partition}`, { type: 'UNKNOWN_TOPIC_OR_PARTITION' });
    const headers = Object.fromEntries(Object.entries(m.headers ?? {}).map(([k, v]) => [k, bytes(String(v))]));
    log.push({ order: ++order, message: { key, value: bytes(m.value), headers, offset: String(log.length), timestamp: String(m.timestamp ?? clock.now()) } });
    return { topicName: topic, partition, errorCode: 0, baseOffset: String(log.length - 1) };
  }
  function wake(topic) {
    for (const g of groups.values()) for (const m of g.members) if (m.topics.has(topic)) m.wake();
  }

  /** Every member finishes the message it is on, then the partitions are shared out again, in turn. */
  async function rebalance(g) {
    g.again = true;
    if (g.rebalancing) return;
    g.rebalancing = true;
    while (g.again) {
      g.again = false;
      g.generation += 1;
      for (const m of g.members) m.wake();
      await Promise.all(g.members.map((m) => Promise.race([m.loops, m.left])));
      await clock.sleep(HOP_MS);
      if (g.again) continue;
      const members = g.members;
      for (const m of members) m.assigned = [];
      for (const topic of new Set(members.flatMap((m) => [...m.topics.keys()]))) {
        const wanting = members.filter((m) => m.topics.has(topic));
        topicOf(topic).partitions.forEach((_, partition) => wanting[partition % wanting.length].assigned.push({ topic, partition }));
      }
      for (const m of members) m.start(g.generation);
    }
    g.rebalancing = false;
  }
  function remove(g, m) {
    if (!g.members.includes(m)) return;
    g.members = g.members.filter((other) => other !== m);
    m.leave();
    rebalance(g);
  }

  function createConsumer({ groupId, sessionTimeout = SESSION_TIMEOUT_MS }, client) {
    if (!groupId) throw new KafkaJSError('Consumer groupId must be a non-empty string.');
    const g = groupOf(groupId);
    const subscriptions = new Map();
    const paused = new Set();
    let connected = false;
    let member = null;
    let options = null;

    function join() {
      let leave;
      const m = {
        id: ++memberSeq,
        client,
        topics: subscriptions,
        assigned: [],
        positions: new Map(),
        seeks: 0,
        loops: Promise.resolve(),
        left: new Promise((resolve) => (leave = resolve)),
        leave: () => leave(),
        wake() {},
      };
      const isMember = () => g.members.includes(m);
      const current = (generation) => isMember() && !m.leaving && !client.dead && g.generation === generation;

      const commit = (topic, partition, offset) => {
        if (!isMember()) throw new KafkaJSError('The coordinator is not aware of this member', { type: 'UNKNOWN_MEMBER_ID' });
        g.committed.set(slot(topic, partition), Number(offset));
      };
      m.commit = commit;

      async function batch({ topic, partition }, generation) {
        const at = slot(topic, partition);
        const start = m.positions.get(at);
        const log = topics.get(topic).partitions[partition].slice(start);
        const seeks = m.seeks;
        let failed = false;
        for (const { message } of log) {
          if (!current(generation) || paused.has(topic) || m.seeks !== seeks) break;
          let expiry;
          const beat = () => {
            clock.clearTimeout(expiry);
            expiry = clock.setTimeout(() => remove(g, m), sessionTimeout);
          };
          beat();
          try {
            await outside(async () =>
              options.eachMessage({
                topic,
                partition,
                message: { ...message, headers: { ...message.headers } },
                heartbeat: async () => {
                  if (client.dead) return never();
                  if (!isMember()) throw new KafkaJSError('The coordinator is not aware of this member', { type: 'UNKNOWN_MEMBER_ID' });
                  beat();
                },
                pause: () => {
                  paused.add(topic);
                  return () => consumer.resume([{ topic }]);
                },
              }),
            );
          } catch (error) {
            failed = true;
            errors.push(error);
          }
          if (client.dead) return never();
          clock.clearTimeout(expiry);
          if (failed) break;
          m.failures = 0;
          if (m.seeks === seeks) m.positions.set(at, Number(message.offset) + 1);
        }
        if (options.autoCommit !== false && isMember() && m.positions.get(at) > (g.committed.get(at) ?? 0)) commit(topic, partition, m.positions.get(at));
        if (failed) {
          m.failures = (m.failures ?? 0) + 1;
          await clock.sleep(Math.min(RETRY.maxMs, RETRY.firstMs * 2 ** (m.failures - 1)));
        }
      }

      async function loop(generation, busy) {
        while (current(generation)) {
          const next = m.assigned.find(
            (a) => !busy.has(slot(a.topic, a.partition)) && !paused.has(a.topic) && m.positions.get(slot(a.topic, a.partition)) < endOf(a.topic, a.partition),
          );
          if (!next) {
            await m.awake;
            continue;
          }
          // Next time, look at the other partitions first.
          m.assigned = [...m.assigned.filter((a) => a !== next), next];
          const key = slot(next.topic, next.partition);
          busy.add(key);
          await clock.sleep(HOP_MS);
          if (current(generation)) await batch(next, generation);
          busy.delete(key);
        }
      }
      const rearm = () => {
        let ring;
        m.awake = new Promise((resolve) => (ring = resolve));
        m.wake = () => {
          rearm();
          ring();
        };
      };
      rearm();

      m.start = (generation) => {
        m.positions.clear();
        for (const { topic, partition } of m.assigned) {
          const at = slot(topic, partition);
          m.positions.set(at, g.committed.get(at) ?? (subscriptions.get(topic) ? 0 : endOf(topic, partition)));
        }
        const busy = new Set();
        const width = options.partitionsConsumedConcurrently ?? 1;
        m.loops = Promise.all(Array.from({ length: width }, () => loop(generation, busy))).then(() => {
          // Thrown out for silence but still alive: it joins again as a new member.
          if (member === m && !isMember() && !client.dead) join();
        });
      };
      member = m;
      g.members.push(m);
      rebalance(g);
      return m;
    }

    const alive =
      (run) =>
      async (...args) => {
        await null;
        return client.dead ? never() : run(...args);
      };
    const leaveGroup = async () => {
      const m = member;
      member = null;
      if (!m) return;
      // It finishes the message it is on and commits before it leaves.
      m.leaving = true;
      m.wake();
      await m.loops;
      remove(g, m);
    };
    const consumer = {
      connect: alive(() => void (connected = true)),
      subscribe: alive(({ topic, topics: many, fromBeginning = false }) => {
        if (member) throw new KafkaJSError('Cannot subscribe to topic while consumer is running');
        for (const name of many ?? [topic]) subscriptions.set(name, fromBeginning);
      }),
      run: alive((config = {}) => {
        if (!connected) throw new KafkaJSError('The consumer is disconnected: call connect() first');
        if (typeof config.eachMessage !== 'function') throw new KafkaJSError('run needs an eachMessage function (this model has no eachBatch)');
        if (!subscriptions.size) throw new KafkaJSError('The consumer is not subscribed to any topic');
        if (member) return;
        options = config;
        join();
      }),
      commitOffsets: alive((list) => {
        if (!member) throw new KafkaJSError('Consumer group was not initialized, consumer#run must be called first');
        for (const { topic, partition, offset } of list) {
          if (!/^\d+$/.test(String(offset))) throw new KafkaJSError(`Offset must be a number in a string, got ${offset}`);
          member.commit(topic, partition, offset);
        }
      }),
      seek({ topic, partition, offset }) {
        if (!member) throw new KafkaJSError('Consumer group was not initialized, consumer#run must be called first');
        member.seeks += 1;
        member.positions.set(slot(topic, partition), Number(offset));
        member.wake();
      },
      pause: (list) => list.forEach(({ topic }) => paused.add(topic)),
      resume(list) {
        for (const { topic } of list) paused.delete(topic);
        member?.wake();
      },
      stop: alive(leaveGroup),
      disconnect: alive(async () => {
        connected = false;
        await leaveGroup();
      }),
    };
    client.consumers.push({ g, sessionTimeout, member: () => member });
    return consumer;
  }

  /** One process's client. After `kill()` it is silent, and its group notices only when the session times out. */
  function connect() {
    const client = { dead: false, consumers: [] };
    const alive =
      (run) =>
      async (...args) => {
        await null;
        return client.dead ? never() : run(...args);
      };
    return {
      producer() {
        let connected = false;
        return {
          connect: alive(() => void (connected = true)),
          disconnect: alive(() => void (connected = false)),
          send: alive(({ topic, messages } = {}) => {
            if (!connected) throw new KafkaJSError('The producer is disconnected', { retriable: true });
            if (!topic) throw new KafkaJSError('Invalid topic');
            if (!Array.isArray(messages)) throw new KafkaJSError(`Invalid messages array [${messages}] for topic "${topic}"`);
            if (failures.length) throw failures.shift();
            if (isDown) throw new KafkaJSError('Connection error: connect ECONNREFUSED', { type: 'CONNECTION', retriable: true });
            const sent = messages.map((m) => append(topic, m));
            wake(topic);
            hooks.fire('afterSend', { topic });
            return client.dead ? never() : sent;
          }),
        };
      },
      consumer: (config = {}) => createConsumer(config, client),
      admin: () => ({
        connect: alive(() => {}),
        disconnect: alive(() => {}),
        createTopics: alive(({ topics: list }) => {
          for (const { topic, numPartitions = 1 } of list) topicOf(topic, numPartitions);
          return true;
        }),
        /** The end of each partition: `[{ partition, offset, high, low }]`, offsets as strings. */
        fetchTopicOffsets: alive((topic) => {
          if (!topics.has(topic)) throw new KafkaJSError('This server does not host this topic-partition', { type: 'UNKNOWN_TOPIC_OR_PARTITION' });
          return topics.get(topic).partitions.map((log, partition) => ({ partition, offset: String(log.length), high: String(log.length), low: '0' }));
        }),
        /** What a group has committed: `[{ topic, partitions: [{ partition, offset }] }]`; "-1" is "never committed". */
        fetchOffsets: alive(({ groupId, topics: names }) =>
          names.map((topic) => ({
            topic,
            partitions: (topics.get(topic)?.partitions ?? []).map((_, partition) => ({ partition, offset: String(groups.get(groupId)?.committed.get(slot(topic, partition)) ?? -1) })),
          })),
        ),
      }),
      kill() {
        client.dead = true;
        for (const c of client.consumers) {
          const m = c.member();
          if (m) clock.setTimeout(() => remove(c.g, m), c.sessionTimeout);
        }
      },
    };
  }

  const text = (v) => {
    if (v === null) return null;
    try {
      return JSON.parse(v.toString());
    } catch {
      return v.toString();
    }
  };
  return {
    ...connect(),
    connect,
    once: hooks.once,
    createTopic: (topic, partitions = 1) => void topicOf(topic, partitions),
    /** Everything in a topic in the order it was written: `{ partition, offset, key, value (parsed), headers }`. */
    messages: (topic) =>
      (topics.get(topic)?.partitions ?? [])
        .flatMap((log, partition) => log.map((e) => ({ order: e.order, partition, offset: Number(e.message.offset), key: e.message.key?.toString() ?? null, value: text(e.message.value), headers: Object.fromEntries(Object.entries(e.message.headers).map(([k, v]) => [k, v.toString()])) })))
        .sort((a, b) => a.order - b.order)
        .map(({ order: _, ...m }) => m),
    /** Check side: puts messages in a topic at once (`value` as an object). */
    put: (topic, ...messages) => {
      const sent = messages.map((m) => append(topic, { ...m, value: m.value === null || typeof m.value === 'string' ? m.value : JSON.stringify(m.value) }));
      wake(topic);
      return sent;
    },
    /** Committed offsets of a group on a topic, by partition (undefined = never committed). */
    committed: (groupId, topic) => (topics.get(topic)?.partitions ?? []).map((_, p) => groups.get(groupId)?.committed.get(slot(topic, p))),
    /** Partitions per live member: `[[{ topic, partition }], …]`. */
    assignment: (groupId) => (groups.get(groupId)?.members ?? []).map((m) => [...m.assigned].sort((a, b) => a.partition - b.partition)),
    /** Errors a message handler threw. */
    errors,
    down: (on = true) => void (isDown = on),
    failNext: (n = 1, error) => {
      for (let i = 0; i < n; i++) failures.push(error ?? new KafkaJSError('Request timed out', { type: 'REQUEST_TIMED_OUT', retriable: true }));
    },
  };
}
