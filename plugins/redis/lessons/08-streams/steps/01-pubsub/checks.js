export default async function check(ctx, t) {
  const { createSettings } = await ctx.load(['createSettings']);
  const { admin, wire } = ctx;
  let stored = { currency: 'EUR', open: true };
  let loads = 0;
  const db = {
    load: async () => (loads++, { ...stored }),
    save: async (patch) => void (stored = { ...stored, ...patch }),
  };
  const clientA = ctx.client();
  const clientB = ctx.client();
  await Promise.all([clientA.ping(), clientB.ping()]);
  const connections = async () => (await admin.client('LIST')).trim().split('\n').length;
  const before = await connections();

  const a = await ctx.call('createSettings runs', () => createSettings(clientA, db));
  const b = await createSettings(clientB, db);
  for (const name of ['get', 'change', 'close']) if (typeof a?.[name] !== 'function') return t.fail(`It has ${name}()`, `The object has no function ${name}.`);

  t.equal([await ctx.call('get runs', () => a.get()), await b.get()], [stored, stored], 'Both servers have the settings');
  loads = 0;
  for (let i = 0; i < 50; i++) await a.get();
  t.equal(loads, 0, 'Reading 50 times comes from memory');

  await ctx.call('change runs', () => b.change({ open: false }));
  t.ok(await ctx.until(async () => (await a.get()).open === false, 1000), 'B changes something, and A sees it', 'Server A still shows the old settings.');
  t.equal((await b.get()).open, false, 'And B itself too');
  t.equal(await ctx.call('Other commands', () => clientA.set('x', 1), 1000), 'OK', 'The normal client still takes other commands');

  // A's connections break; the change is published while A isn't there.
  ctx.expectBreaks();
  await a.get();
  wire.cut({ stayDown: true });
  await db.save({ currency: 'INR' });
  await admin.publish('settings:changed', 'changed');
  wire.up();
  const caught = await ctx.until(async () => (await a.get()).currency === 'INR', 3000);
  t.ok(caught, 'After a lost connection A does not go on with its old copy', 'A missed the message while it was away, and shows the old currency until the next change.');

  await ctx.call('close runs', () => a.close());
  await b.close();
  t.ok(await ctx.until(async () => (await connections()) <= before, 1500), 'close() closes the connection it opened', 'A connection is still open.');
  t.equal((await ctx.attempt(() => clientA.ping(), 2000)).value, 'PONG', 'And leaves the client it was given open');
}
