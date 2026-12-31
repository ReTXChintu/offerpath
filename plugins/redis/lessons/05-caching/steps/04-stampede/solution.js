import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

const releaseOwn = `
  if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end
  return 0
`;

export async function getReport(redis, build, id) {
  const key = `report:${id}`;
  const lock = `lock:report:${id}`;
  const read = async () => JSON.parse(await redis.get(key));

  for (;;) {
    const cached = await read();
    if (cached) return cached;

    const token = randomUUID();
    if (await redis.set(lock, token, 'PX', 4000, 'NX')) {
      try {
        // The one before us may have finished between our look and our lock.
        const ready = await read();
        if (ready) return ready;
        const report = await build(id);
        await redis.set(key, JSON.stringify(report), 'EX', 60);
        return report;
      } finally {
        await redis.eval(releaseOwn, 1, lock, token);
      }
    }
    await sleep(25 + Math.random() * 25);
  }
}
