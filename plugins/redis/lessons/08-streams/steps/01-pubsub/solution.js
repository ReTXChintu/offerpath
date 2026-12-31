const CHANNEL = 'settings:changed';

export async function createSettings(redis, db) {
  let copy = null;
  const forget = () => {
    copy = null;
  };

  // A subscribed connection can't do anything else, so it is a second one.
  const subscriber = redis.duplicate();
  subscriber.on('message', forget);
  // After every (re)connect: a change may have been missed.
  subscriber.on('ready', forget);
  subscriber.on('error', () => {});
  await subscriber.subscribe(CHANNEL);

  return {
    async get() {
      copy ??= await db.load();
      return copy;
    },
    async change(patch) {
      await db.save(patch);
      await redis.publish(CHANNEL, 'changed');
    },
    async close() {
      subscriber.disconnect();
    },
  };
}
