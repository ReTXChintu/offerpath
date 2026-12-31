const waiting = new Map();

export async function getReport(redis, build, id) {
  const key = `report:${id}`;
  const cached = await redis.get(key);
  if (cached) return JSON.parse(cached);

  // One build per process.
  if (!waiting.has(id)) {
    const work = build(id).then(async (report) => {
      await redis.set(key, JSON.stringify(report), 'EX', 60);
      return report;
    });
    waiting.set(id, work);
  }
  return waiting.get(id);
}
