export async function createSettings(redis, db) {
  let copy = null;

  return {
    async get() {
      copy ??= await db.load();
      return copy;
    },
    async change(patch) {
      await db.save(patch);
      copy = null;
    },
    async close() {},
  };
}
