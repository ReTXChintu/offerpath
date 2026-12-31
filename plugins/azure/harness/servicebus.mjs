// A model of Azure Service Bus queues, shaped like `@azure/service-bus` v7.
// There is no Service Bus emulator that ships without Docker, so the lessons
// use this one, on the virtual clock (clock.mjs).
//
//   const bus = createServiceBus(clock);
//   bus.queue('payments', { maxDeliveryCount: 3, requiresSession: false });
//   const client = bus.client();                 // what a ServiceBusClient gives you
//
// Modelled: peek-lock and receive-and-delete, locks that run out (MessageLockLost),
// automatic lock renewal, complete, abandon, defer, dead-letter with a reason, the
// delivery limit, the dead-letter queue as a sub-queue, subscribe with
// autoCompleteMessages and maxConcurrentCalls, sessions (one receiver at a time,
// in order), duplicate detection by messageId, scheduled messages, time to live.
// Simplified: one namespace, no topics, transactions, forwarding or throttling;
// a delivery takes no time; a session's lock ends only with its receiver or a crash.
import { randomUUID } from 'node:crypto';

const MINUTE = 60_000;

export class ServiceBusError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ServiceBusError';
    this.code = code;
    this.retryable = ['ServiceBusy', 'ServiceTimeout', 'ServiceCommunicationProblem'].includes(code);
  }
}

export function createServiceBus(clock) {
  const queues = new Map();
  let sequence = 0;

  function queue(name, { lockDurationMs = MINUTE, maxDeliveryCount = 10, requiresSession = false, duplicateWindowMs = 0 } = {}) {
    const q = { name, lockDurationMs, maxDeliveryCount, requiresSession, duplicateWindowMs, active: [], locked: new Map(), deferred: new Map(), dead: null, seen: new Map(), sessions: new Map(), waiters: new Set(), log: [] };
    q.dead = { name: `${name}/$DeadLetterQueue`, lockDurationMs, maxDeliveryCount: Infinity, active: [], locked: new Map(), deferred: new Map(), sessions: new Map(), waiters: new Set(), log: q.log };
    queues.set(name, q);
    return q;
  }
  const find = (name) => {
    const q = queues.get(name);
    if (!q) throw new ServiceBusError('MessagingEntityNotFound', `The messaging entity '${name}' could not be found.`);
    return q;
  };
  const wake = (q) => {
    for (const w of [...q.waiters]) w();
  };
  const insert = (q, m) => {
    // A message goes back to its place: queues are ordered by sequence number.
    const at = q.active.findIndex((x) => x.sequenceNumber > m.sequenceNumber);
    q.active.splice(at < 0 ? q.active.length : at, 0, m);
    wake(q);
  };
  const toDeadLetter = (q, m, reason, description) => {
    q.log.push({ event: 'dead-letter', messageId: m.messageId, reason });
    insert(q.dead, { ...m, deliveryCount: 0, deadLetterReason: reason, deadLetterErrorDescription: description, deadLetterSource: q.name });
  };

  function send(q, message) {
    if (message === null || typeof message !== 'object' || !('body' in message))
      throw new TypeError('Provided value for "messages" must be of type ServiceBusMessage: an object with a "body".');
    if (q.requiresSession && !message.sessionId)
      throw new ServiceBusError('InvalidOperationError', 'The SessionId was not set on a message, and it cannot be sent to the entity. Entities that have session support enabled can only receive messages that have the SessionId set to a valid value.');
    const now = clock.now();
    const messageId = message.messageId ?? randomUUID();
    if (q.duplicateWindowMs) {
      const before = q.seen.get(messageId);
      if (before !== undefined && now - before < q.duplicateWindowMs) {
        q.log.push({ event: 'duplicate', messageId });
        return;
      }
      q.seen.set(messageId, now);
    }
    const m = {
      ...structuredClone(message),
      messageId,
      sequenceNumber: ++sequence,
      enqueuedTimeUtc: new Date(now),
      deliveryCount: 0,
    };
    q.log.push({ event: 'send', messageId, sessionId: message.sessionId, at: now });
    const due = message.scheduledEnqueueTimeUtc ? message.scheduledEnqueueTimeUtc.getTime() - now : 0;
    if (due > 0) clock.setTimeout(() => insert(q, m), due);
    else insert(q, m);
  }

  function client() {
    const receivers = new Set();
    let closed = false;
    const alive = () => {
      if (closed) throw new ServiceBusError('GeneralError', 'The connection to the Service Bus is closed.');
    };

    function makeReceiver(q, { receiveMode = 'peekLock', maxAutoLockRenewalDurationInMs = 5 * MINUTE, session = null } = {}) {
      const mine = new Map();
      const subscriptions = new Set();
      let open = true;

      const release = (m, lock) => {
        clock.clearTimeout(lock.timer);
        q.locked.delete(m.sequenceNumber);
        mine.delete(m.sequenceNumber);
      };
      const giveBack = (m) => {
        m.deliveryCount++;
        if (m.deliveryCount >= q.maxDeliveryCount)
          toDeadLetter(q, m, 'MaxDeliveryCountExceeded', `Message could not be consumed after ${q.maxDeliveryCount} delivery attempts.`);
        else insert(q, m);
      };
      function lockIt(m, ms) {
        const lock = { until: clock.now() + ms, timer: null };
        const arm = () => {
          clock.clearTimeout(lock.timer);
          lock.timer = clock.setTimeout(() => {
            release(m, lock);
            q.log.push({ event: 'lock-lost', messageId: m.messageId, at: clock.now() });
            giveBack(m);
          }, lock.until - clock.now());
        };
        lock.extend = (to) => {
          lock.until = Math.max(lock.until, to);
          arm();
        };
        arm();
        q.locked.set(m.sequenceNumber, lock);
        mine.set(m.sequenceNumber, { m, lock });
      }
      function take() {
        const now = clock.now();
        for (let i = 0; i < q.active.length; i++) {
          const m = q.active[i];
          if (m.timeToLive !== undefined && now - m.enqueuedTimeUtc.getTime() >= m.timeToLive) {
            q.active.splice(i--, 1);
            continue;
          }
          if (session !== null && m.sessionId !== session) continue;
          q.active.splice(i, 1);
          q.log.push({ event: 'deliver', messageId: m.messageId, sessionId: m.sessionId, at: now });
          if (receiveMode === 'peekLock') lockIt(m, q.lockDurationMs + maxAutoLockRenewalDurationInMs);
          return { ...m, body: structuredClone(m.body), lockToken: receiveMode === 'peekLock' ? randomUUID() : undefined, lockedUntilUtc: new Date(now + q.lockDurationMs) };
        }
        return null;
      }
      const nextWake = (ms) =>
        new Promise((resolve) => {
          let timer;
          const done = () => {
            q.waiters.delete(done);
            clock.clearTimeout(timer);
            resolve();
          };
          q.waiters.add(done);
          if (ms !== Infinity) timer = clock.setTimeout(done, ms);
        });
      const settle = async (message, event, then) => {
        alive();
        const held = mine.get(message?.sequenceNumber);
        if (receiveMode !== 'peekLock') throw new ServiceBusError('InvalidOperationError', 'The operation is only supported in "peekLock" receive mode.');
        if (!held)
          throw new ServiceBusError(
            'MessageLockLost',
            'The lock supplied is invalid. Either the lock expired, or the message has already been removed from the queue.',
          );
        release(held.m, held.lock);
        q.log.push({ event, messageId: held.m.messageId, sessionId: held.m.sessionId, at: clock.now() });
        then?.(held.m);
      };

      const receiver = {
        entityPath: q.name,
        receiveMode,
        ...(session !== null ? { sessionId: session } : {}),
        get isClosed() {
          return !open;
        },
        async receiveMessages(maxMessageCount, { maxWaitTimeInMs = MINUTE } = {}) {
          alive();
          if (!Number.isInteger(maxMessageCount) || maxMessageCount < 1) throw new TypeError('"maxMessageCount" must be a number greater than 0.');
          // A loop that never ends on virtual time: let the clock's own loop see it and give up.
          if (q.log.length > 5000) for (let i = 0; i < 3; i++) await clock.settle();
          const deadline = clock.now() + maxWaitTimeInMs;
          const out = [];
          while (open) {
            for (let m = take(); m; m = out.length < maxMessageCount ? take() : null) out.push(m);
            if (out.length || clock.now() >= deadline) break;
            await nextWake(deadline - clock.now());
          }
          return out;
        },
        async peekMessages(maxMessageCount) {
          return q.active.filter((m) => session === null || m.sessionId === session).slice(0, maxMessageCount).map((m) => structuredClone(m));
        },
        completeMessage: (m) => settle(m, 'complete'),
        abandonMessage: (m, propertiesToModify) =>
          settle(m, 'abandon', (x) => {
            if (propertiesToModify) x.applicationProperties = { ...x.applicationProperties, ...propertiesToModify };
            giveBack(x);
          }),
        deferMessage: (m) => settle(m, 'defer', (x) => q.deferred.set(x.sequenceNumber, x)),
        deadLetterMessage: (m, { deadLetterReason, deadLetterErrorDescription, ...properties } = {}) =>
          settle(m, 'dead-letter-request', (x) => {
            if (Object.keys(properties).length) x.applicationProperties = { ...x.applicationProperties, ...properties };
            if (q.dead) toDeadLetter(q, x, deadLetterReason, deadLetterErrorDescription);
            else insert(q, x);
          }),
        async receiveDeferredMessages(numbers) {
          return [numbers].flat().flatMap((n) => {
            const m = q.deferred.get(n);
            if (!m) return [];
            q.deferred.delete(n);
            lockIt(m, q.lockDurationMs);
            return [structuredClone(m)];
          });
        },
        async renewMessageLock(m) {
          const held = mine.get(m?.sequenceNumber);
          if (!held) throw new ServiceBusError('MessageLockLost', 'The lock supplied is invalid. Either the lock expired, or the message has already been removed from the queue.');
          held.lock.extend(clock.now() + q.lockDurationMs);
          return new Date(clock.now() + q.lockDurationMs);
        },
        subscribe({ processMessage, processError }, { autoCompleteMessages = true, maxConcurrentCalls = 1 } = {}) {
          if (typeof processMessage !== 'function' || typeof processError !== 'function')
            throw new TypeError('subscribe needs an object with the functions "processMessage" and "processError".');
          let running = true;
          const worker = async () => {
            while (running && open && !closed) {
              const m = take();
              if (!m) {
                await nextWake(Infinity);
                continue;
              }
              try {
                await processMessage(m);
                if (autoCompleteMessages && receiveMode === 'peekLock' && mine.has(m.sequenceNumber)) await receiver.completeMessage(m);
              } catch (error) {
                if (closed) return;
                await processError({ error, errorSource: 'processMessageCallback', entityPath: q.name, fullyQualifiedNamespace: 'sb-lab.servicebus.windows.net' });
                if (autoCompleteMessages && receiveMode === 'peekLock' && mine.has(m.sequenceNumber)) await receiver.abandonMessage(m);
              }
            }
          };
          for (let i = 0; i < maxConcurrentCalls; i++) void worker();
          const subscription = {
            async close() {
              running = false;
              wake(q);
            },
          };
          subscriptions.add(subscription);
          return subscription;
        },
        ...(session !== null
          ? {
              getSessionState: async () => q.sessions.get(session)?.state ?? null,
              setSessionState: async (state) => void (q.sessions.get(session).state = structuredClone(state)),
              renewSessionLock: async () => new Date(clock.now() + q.lockDurationMs),
            }
          : {}),
        async close() {
          if (!open) return;
          open = false;
          for (const s of subscriptions) await s.close();
          if (session !== null) {
            for (const { m, lock } of [...mine.values()]) {
              release(m, lock);
              giveBack(m);
            }
            const s = q.sessions.get(session);
            if (s) s.owner = null;
            wake(q);
          }
          receivers.delete(receiver);
        },
        /** The lab's own: the process died. Locks run out by themselves; a session is free at once. */
        crash() {
          open = false;
          for (const { m, lock } of mine.values()) {
            lock.until = 0;
            if (session !== null) lock.extend(clock.now());
            else lock.extend(clock.now() + q.lockDurationMs);
            void m;
          }
          if (session !== null) q.sessions.get(session).owner = null;
        },
      };
      receivers.add(receiver);
      return receiver;
    }

    const owns = (q, id) => {
      if (!q.sessions.has(id)) q.sessions.set(id, { owner: null, state: null });
      return q.sessions.get(id);
    };
    const openSession = (q, id, options) => {
      const receiver = makeReceiver(q, { ...options, session: id });
      owns(q, id).owner = receiver;
      return receiver;
    };
    const needSessions = (q) => {
      if (!q.requiresSession) throw new ServiceBusError('InvalidOperationError', `The queue '${q.name}' has no sessions. Create it with requiresSession.`);
    };

    return {
      fullyQualifiedNamespace: 'sb-lab.servicebus.windows.net',
      createSender(name) {
        alive();
        return {
          entityPath: name,
          async sendMessages(messages) {
            alive();
            const q = find(name);
            const list = Array.isArray(messages) ? messages : messages?.messages ?? [messages];
            for (const m of list) send(q, m);
          },
          async createMessageBatch() {
            const messages = [];
            return {
              messages,
              get count() {
                return messages.length;
              },
              tryAddMessage: (m) => (messages.length < 1000 ? Boolean(messages.push(m)) : false),
            };
          },
          async scheduleMessages(messages, at) {
            const q = find(name);
            const list = [messages].flat();
            for (const m of list) send(q, { ...m, scheduledEnqueueTimeUtc: at });
            return list.map((_, i) => sequence - list.length + 1 + i);
          },
          async close() {},
        };
      },
      createReceiver(name, options = {}) {
        alive();
        const q = find(name);
        if (options.subQueueType === 'deadLetter') return makeReceiver(q.dead, { ...options });
        if (q.requiresSession)
          throw new ServiceBusError('InvalidOperationError', `It is not possible for an entity that requires sessions to create a non-sessionful message receiver ('${name}').`);
        return makeReceiver(q, options);
      },
      async acceptSession(name, id, options) {
        alive();
        const q = find(name);
        needSessions(q);
        if (owns(q, id).owner) throw new ServiceBusError('SessionCannotBeLocked', `The requested session '${id}' cannot be accepted. It may be locked by another receiver.`);
        return openSession(q, id, options);
      },
      async acceptNextSession(name, options) {
        alive();
        const q = find(name);
        needSessions(q);
        const deadline = clock.now() + MINUTE;
        for (;;) {
          const m = q.active.find((x) => !owns(q, x.sessionId).owner);
          if (m) return openSession(q, m.sessionId, options);
          if (clock.now() >= deadline) throw new ServiceBusError('ServiceTimeout', 'The operation did not complete within the allotted time: no session with messages is free.');
          await new Promise((resolve) => {
            const done = () => {
              q.waiters.delete(done);
              clock.clearTimeout(timer);
              resolve();
            };
            const timer = clock.setTimeout(done, deadline - clock.now());
            q.waiters.add(done);
          });
        }
      },
      async close() {
        for (const r of [...receivers]) await r.close();
        closed = true;
      },
      /** The lab's own: the process with this client dies here. */
      crash() {
        for (const r of receivers) r.crash();
        closed = true;
      },
    };
  }

  return {
    queue,
    client,
    /** What a check looks at: bodies waiting, in the dead-letter queue, locked, and what happened. */
    state(name) {
      const q = find(name);
      return {
        active: q.active.map((m) => structuredClone(m)),
        dead: q.dead.active.map((m) => structuredClone(m)),
        locked: q.locked.size,
        log: q.log.slice(),
      };
    },
  };
}
