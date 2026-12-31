import http from 'node:http';

export default async function check(ctx, t) {
  const { createApi } = await ctx.load(['createApi']);
  const { Queue, Worker } = await import('bullmq');
  const { admin } = ctx;
  const queue = new Queue('reports', { connection: ctx.connection });

  const handler = await ctx.call('createApi runs', () => createApi({ redis: ctx.redis, queue }));
  let crash = null;
  const server = http.createServer((req, res) => {
    Promise.resolve(handler(req, res)).catch((error) => {
      crash ??= ctx.describe(error);
      if (!res.headersSent) res.writeHead(500);
      res.end('{}');
    });
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${server.address().port}`;
  const ask = async (method, path, body) => {
    const res = await fetch(base + path, { method, body: body && JSON.stringify(body), signal: AbortSignal.timeout(4000) });
    return { status: res.status, body: await res.json(), retryAfter: res.headers.get('retry-after') };
  };
  const post = (customerId, month) => ctx.call('POST /reports answers', () => ask('POST', '/reports', { customerId, month }));
  const get = (id) => ctx.call('GET /reports/:id answers', () => ask('GET', `/reports/${id}`));
  const jobs = () => queue.getJobs(['waiting', 'delayed', 'active', 'prioritized', 'completed', 'failed']);

  const first = await post('asha', '2026-05');
  t.equal([first.status, first.body], [202, { id: 'asha-2026-05', status: 'queued' }], 'An order: 202 with the report’s id', crash ?? undefined);
  const [job] = await jobs();
  t.equal([job?.name, job?.data, job?.opts.attempts], ['build', { customerId: 'asha', month: '2026-05' }, 3], 'A job `build` is in the queue, with 3 attempts');
  await Promise.all([post('asha', '2026-05'), post('asha', '2026-05')]);
  t.equal((await jobs()).length, 1, 'A double click: still one job', `There are ${(await jobs()).length} jobs for one report.`);
  t.equal((await get('asha-2026-05')).body, { id: 'asha-2026-05', status: 'queued' }, 'GET says queued');
  const unknown = await get('nobody-2020-01');
  t.equal([unknown.status, unknown.body], [404, { error: 'unknown report' }], 'An unknown report is a 404');

  // A worker of ours: it stores the report, or fails.
  let broken = true;
  const worker = new Worker('reports', async ({ data: { customerId, month } }) => {
    if (broken) throw new Error('no sales data');
    await admin.set(`report:${customerId}-${month}`, JSON.stringify({ total: 77 }), 'EX', 86_400);
  }, { connection: ctx.connection });
  worker.on('error', () => undefined);
  const settled = (id, status) => ctx.until(async () => (await get(id)).body.status === status, 3000);
  if (!t.ok(await settled('asha-2026-05', 'failed'), 'After three failed attempts GET says failed', `It says ${ctx.show((await get('asha-2026-05')).body)}.`)) return;
  broken = false;
  const retried = await post('asha', '2026-05');
  t.equal(retried.status, 202, 'Ordered again: 202');
  t.ok(await settled('asha-2026-05', 'done'), 'And the failed job runs again', 'Nothing happened: a job with this id exists already, so adding it did nothing.');
  t.equal((await get('asha-2026-05')).body, { id: 'asha-2026-05', status: 'done', report: { total: 77 } }, 'GET gives the finished report');
  const cached = await post('asha', '2026-05');
  t.equal([cached.status, cached.body], [200, { id: 'asha-2026-05', status: 'done' }], 'Ordering a finished report: 200, done');

  await admin.del('report:asha-2026-05');
  await post('ben', '2026-04');
  await settled('ben-2026-04', 'done');
  await admin.del('report:ben-2026-04');
  await ctx.sleep(20);
  await post('ben', '2026-04');
  t.ok(await settled('ben-2026-04', 'done'), 'When a report has expired it can be built again', 'The completed job is still there and blocks its id.');
  await worker.close();

  // Not across the edge of a window.
  const left = 10_000 - (Date.now() % 10_000);
  if (left < 1500) await ctx.sleep(left + 20);
  const burst = await Promise.all(Array.from({ length: 9 }, (_, i) => post('chen', `2025-0${i + 1}`)));
  const refused = burst.filter((r) => r.status === 429);
  t.equal([burst.filter((r) => r.status === 202).length, refused.length], [5, 4], 'Nine orders at once by one customer: 5 accepted, 4 refused with 429');
  t.ok(refused.length > 0 && refused.every((r) => /^\d+$/.test(r.retryAfter ?? '') && r.retryAfter >= 1 && r.retryAfter <= 10), '`retry-after` says how many seconds to wait', `It is ${ctx.show(refused[0]?.retryAfter)}.`);
  t.equal((await jobs()).filter((j) => j.data.customerId === 'chen').length, 5, 'Refused orders add no job');
  t.equal((await post('dora', '2026-05')).status, 202, 'Another customer is not affected');
  if (crash) t.fail('No request crashed', crash);
  server.closeAllConnections();
  server.close();
}
