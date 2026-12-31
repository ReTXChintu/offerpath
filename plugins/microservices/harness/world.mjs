// One small distributed system per check: a network, a database, a RabbitMQ
// broker and a Kafka cluster on one virtual clock. `process(name)` gives a
// service its own connections, and `kill()` ends it the way a crash does:
// nothing it was waiting for ever comes back, its open transaction is rolled
// back, RabbitMQ sees the closed connection at once and Kafka notices when the
// session times out. (Work a dead process does purely in memory can't be
// stopped, but it can no longer reach anything.)
import { createDb } from './db.mjs';
import { createKafka } from './kafka.mjs';
import { createNet } from './net.mjs';
import { createRabbit } from './rabbit.mjs';

export function createWorld(clock) {
  const net = createNet(clock);
  const db = createDb();
  const rabbit = createRabbit(clock);
  const kafka = createKafka(clock);
  return {
    clock,
    net,
    db,
    rabbit,
    kafka,
    /** A service's own connections. `store` when it has its own database (`createDb()`). */
    async process({ store = db } = {}) {
      const parts = { net: net.connect(), db: store.connect(), kafka: kafka.connect(), connection: await rabbit.connect() };
      const kill = () => Object.values(parts).forEach((p) => p.kill());
      return { ...parts, channel: await parts.connection.createChannel(), kill };
    },
    createDb,
  };
}
