// A worker in a process of its own. It tells what it does, and it can hang on purpose.
const workerProcess = `
import { Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { buildReport } from './main.mjs';
const connection = JSON.parse(process.env.REDIS);
const redis = new Redis(connection);
let hangAt = '';
const hang = (what) => { if (what === hangAt) { process.send({ type: 'hanging' }); return new Promise(() => {}); } };
const sales = [120, 0, 45, 60];
const worker = new Worker('reports', (job) => buildReport(job, {
  redis,
  async readSales(customerId, month, week) {
    process.send({ type: 'read', week });
    await new Promise((r) => setTimeout(r, 30));
    await hang('week ' + week);
    return sales[week - 1];
  },
  async sendMail(mail) {
    process.send({ type: 'mail', mail });
    await hang('mail');
  },
}), { connection, autorun: false, lockDuration: 500, stalledInterval: 150, maxStalledCount: 5 });
worker.on('error', () => {});
worker.on('completed', () => process.send({ type: 'completed' }));
worker.on('failed', (job, error) => process.send({ type: 'failed', reason: error.message }));
await worker.waitUntilReady();
process.on('message', (m) => { hangAt = m.hangAt; void worker.run(); });
process.send({ type: 'ready' });
`;

export default async function check(ctx, t) {
  await ctx.load(['buildReport']);
  const { admin } = ctx;
  const queue = await ctx.queue('reports');
  // The mail service drops a key it has seen.
  const delivered = (messages) => {
    const seen = new Set();
    return messages.filter((m) => m.type === 'mail').map((m) => m.mail).filter(({ idempotencyKey: key }) => key === undefined || (!seen.has(key) && seen.add(key)));
  };
  const reads = (p) => p.messages.filter((m) => m.type === 'read').map((m) => m.week);
  const go = (p, hangAt = '') => p.send({ hangAt });
  const expected = (customerId) => ({ customerId, month: '2026-05', weeks: [120, 0, 45, 60], total: 225 });
  const order = (customerId) => queue.add('build', { customerId, month: '2026-05' }, { jobId: `${customerId}-2026-05`, attempts: 3, removeOnComplete: true });
  const report = async (customerId) => JSON.parse(await admin.get(`report:${customerId}-2026-05`));

  // Three processes, ready to begin when they are told to.
  const [first, second, third] = [1, 2, 3].map(() => ctx.process(workerProcess));
  for (const p of [first, second, third])
    if ((await p.message('ready', 10_000))?.type !== 'ready') return t.fail('The worker processes start', p.stderr() || 'They did not start in time.');

  // 1. The first worker dies while it reads week 4.
  await order('asha');
  go(first, 'week 4');
  if ((await first.message('hanging', 6000))?.type !== 'hanging') return t.fail('The handler reads the four weeks, one after the other', first.messages.find((m) => m.type === 'failed')?.reason ?? 'readSales was not called for week 4.');
  t.equal(reads(first), [1, 2, 3, 4], 'The first worker reads week after week');
  await first.kill();

  // 2. The next one finishes the report, and dies right after the mail was sent.
  go(second, 'mail');
  await second.message('hanging', 6000);
  t.equal(reads(second), [4], 'The first worker died in week 4: the next one reads only week 4', `It read the weeks ${reads(second).join(', ') || '(none)'}. The work of the dead worker was lost (a week with 0 sales is finished, too).`);
  t.equal(await report('asha'), expected('asha'), 'The report is right: the saved weeks and the new one together');
  const ttl = await admin.ttl('report:asha-2026-05');
  t.ok(ttl > 86_300 && ttl <= 86_400, 'It is kept for 24 hours', `Its time to live is ${ttl} seconds.`);
  await second.kill();

  // 3. The last one: everything is there, only the job isn't completed.
  go(third);
  const end = await third.message('completed', 6000);
  t.equal(end?.type, 'completed', 'The second worker died after the mail, and the third completes the job', third.messages.find((m) => m.type === 'failed')?.reason);
  t.equal(reads(third), [], 'It reads nothing again');
  const mails = delivered([...second.messages, ...third.messages]);
  t.equal(mails.length, 1, 'After two crashes the customer has got one mail', `The customer got ${mails.length} mails.`);
  t.equal([mails[0]?.to, mails[0]?.reportId], ['asha', 'asha-2026-05'], 'It is about the right report');

  // 4. A second customer gets a mail of their own.
  await order('ben');
  await ctx.until(async () => third.messages.filter((m) => m.type === 'completed').length >= 2, 4000);
  t.equal([await report('ben'), delivered([...second.messages, ...third.messages]).length], [expected('ben'), 2], 'Another customer gets their own report and their own mail', 'Is the key for the mail the same for all customers?');
  const keys = (await admin.keys('*')).filter((k) => !k.startsWith('bull:'));
  const forever = [];
  for (const key of keys) if ((await admin.ttl(key)) === -1) forever.push(key);
  t.equal(forever, [], 'Every key it made has an expiry', `These stay in memory for ever: ${forever.join(', ')}.`);
}
