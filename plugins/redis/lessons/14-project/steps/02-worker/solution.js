const ONE_DAY = 24 * 60 * 60;

export async function buildReport(job, { redis, readSales, sendMail }) {
  const { customerId, month } = job.data;
  const id = `${customerId}-${month}`;
  const partsKey = `report:${id}:weeks`;

  // What an earlier run has finished before it died.
  const finished = await redis.hgetall(partsKey);

  const weeks = [];
  for (const week of [1, 2, 3, 4]) {
    if (finished[week] === undefined) {
      const sales = await readSales(customerId, month, week);
      await redis.multi().hset(partsKey, week, sales).expire(partsKey, ONE_DAY).exec();
      weeks.push(sales);
    } else {
      weeks.push(Number(finished[week]));
    }
  }

  const total = weeks.reduce((sum, n) => sum + n, 0);
  await redis.set(`report:${id}`, JSON.stringify({ customerId, month, weeks, total }), 'EX', ONE_DAY);
  await sendMail({ to: customerId, reportId: id, idempotencyKey: `report-ready-${id}` });
}
