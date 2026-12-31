export default async function check(ctx, t) {
  const mod = await ctx.load(['startImport']);
  if (!mod) return;
  const w = ctx.world();
  const start = async () => {
    const p = await w.process();
    const saved = [];
    const save = async ({ n }) => {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      saved.push(n);
    };
    const consumer = p.kafka.consumer({ groupId: 'import' });
    const r = await ctx.until(mod.startImport({ consumer, save }, { every: 3 }));
    return { ...p, saved, ok: ctx.finished(t, r, 'The import starts') };
  };
  const put = (...ns) => w.kafka.put('products', ...ns.map((n) => ({ value: { n } })));
  const committed = () => w.kafka.committed('import', 'products')[0];

  const a = await start();
  if (!a.ok) return;
  put(0, 1, 2, 3, 4, 5, 6, 7);
  await ctx.clock.advance(2500);
  t.equal(committed(), undefined, 'After two messages nothing is committed yet');
  await ctx.clock.advance(1000);
  t.equal([a.saved.length, committed()], [3, 3], 'After the third one, 3 is committed');
  await ctx.run();
  t.equal([a.saved, committed()], [[0, 1, 2, 3, 4, 5, 6, 7], 6], 'After eight, all are saved and 6 is committed', w.kafka.errors.length ? `The handler threw: ${ctx.describe(w.kafka.errors[0])}` : undefined);
  put(8);
  await ctx.clock.advance(500);
  a.kill();
  const b = await start();
  await ctx.run();
  t.equal([b.saved, committed()], [[6, 7, 8], 9], 'The process dies while it saves 8: the next one saves 6, 7 and 8, and commits 9', b.saved.includes(8) ? undefined : 'Message 8 is lost.');
}
