export default async function check(ctx, t) {
  const mod = await ctx.load(['createReportHandler']);
  if (!mod) return;
  const w = ctx.world();
  const rendered = [];
  const start = async (server) => {
    const p = await w.process();
    const renderPage = async (reportId, page) => {
      await new Promise((resolve) => setTimeout(resolve, 8000));
      rendered.push(`${reportId}/${page}`);
    };
    const consumer = p.kafka.consumer({ groupId: 'reports' });
    await consumer.connect();
    await consumer.subscribe({ topic: 'reports', fromBeginning: true });
    await consumer.run({ eachMessage: mod.createReportHandler({ renderPage, server }) });
    return p;
  };
  const servers = [await start('A'), await start('B')];
  await ctx.run();
  const pages = (id) => rendered.filter((r) => r.startsWith(`${id}/`)).length;
  w.kafka.put('reports', { key: 'small', value: { reportId: 'small', pages: 2 } });
  await ctx.run({ maxMs: 600_000 });
  t.equal(pages('small'), 2, 'A report with 2 pages is rendered once', w.kafka.errors.length ? `The handler threw: ${ctx.describe(w.kafka.errors[0])}` : undefined);
  w.kafka.put('reports', { key: 'large', value: { reportId: 'large', pages: 12 } });
  await ctx.run({ maxMs: 600_000 });
  t.equal(pages('large'), 12, 'A report with 12 pages (96 seconds) is rendered once',
    `${pages('large')} pages were rendered for a report with 12. After 30 silent seconds the group gave the job to the other server.`);
  t.equal(w.kafka.committed('reports', 'reports'), [2], 'Both jobs are committed');
  servers.forEach((p) => p.kill());
}
