const ONE_DAY = 24 * 60 * 60;

export async function buildReport(job, { redis, readSales, sendMail }) {
  const { customerId, month } = job.data;
  const id = `${customerId}-${month}`;

  const weeks = [];
  for (const week of [1, 2, 3, 4]) {
    weeks.push(await readSales(customerId, month, week));
  }

  const total = weeks.reduce((sum, n) => sum + n, 0);
  await redis.set(`report:${id}`, JSON.stringify({ customerId, month, weeks, total }), 'EX', ONE_DAY);
  await sendMail({ to: customerId, reportId: id });
}
