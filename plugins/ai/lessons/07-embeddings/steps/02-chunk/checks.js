export default async function check(ctx, t) {
  const mod = await ctx.load(['chunkDocument']);
  if (!mod) return;
  const doc = {
    id: 'plans', title: 'Plans', tenantId: 'acme', audience: 'customer',
    text: '# Plans\n\nWe have two plans. Both are paid per month.\n\n## Changing\n\nAn owner can change the plan. The change is active at once. You pay the difference. A lower plan starts next month. Nothing is lost.\n\n## Ending\n\nWrite to us.',
  };
  const count = (text) => text.split(/\s+/).filter(Boolean).length; // words, so that the numbers are easy to follow
  const run = (options, d = doc) => mod.chunkDocument(d, { count, ...options });
  const texts = (list) => list?.map?.((c) => c.text) ?? list;

  const wide = run({ maxTokens: 100 });
  t.equal(texts(wide), [
    'Plans\nWe have two plans. Both are paid per month.',
    'Plans > Changing\nAn owner can change the plan. The change is active at once. You pay the difference. A lower plan starts next month. Nothing is lost.',
    'Plans > Ending\nWrite to us.',
  ], 'With room for everything: one chunk per section, each with its title and heading');
  t.equal(wide?.[1], { id: 'plans#1', docId: 'plans', title: 'Plans', heading: 'Changing', tenantId: 'acme', audience: 'customer', text: wide?.[1]?.text }, 'A chunk has its id, its document, its heading and who may see it');
  t.equal([wide?.[0]?.heading, wide?.map?.((c) => c.id)], [null, ['plans#0', 'plans#1', 'plans#2']], 'The ids count through the whole document, and the first part has the heading null');

  const tight = run({ maxTokens: 15 });
  t.equal(texts(tight)?.slice(1, -1), [
    'Plans > Changing\nAn owner can change the plan. The change is active at once.',
    'Plans > Changing\nThe change is active at once. You pay the difference.',
    'Plans > Changing\nYou pay the difference. A lower plan starts next month.',
    'Plans > Changing\nA lower plan starts next month. Nothing is lost.',
  ], 'A limit of 15 words: a long section becomes several chunks, and each begins with the last sentence of the one before');
  t.ok(tight.every((c) => count(c.text) <= 15), 'No chunk is over the limit, with its first line', `The sizes: ${tight.map((c) => count(c.text)).join(', ')}.`);
  const tiny = run({ maxTokens: 10 });
  t.equal(texts(tiny)?.slice(1, -1), [
    'Plans > Changing\nAn owner can change the plan.',
    'Plans > Changing\nThe change is active at once.',
    'Plans > Changing\nYou pay the difference.',
    'Plans > Changing\nA lower plan starts next month.',
    'Plans > Changing\nNothing is lost.',
  ], 'A limit of 10: no room for the repeated sentence, so it is left out', `The chunks: ${ctx.show(texts(tiny))}`);
  t.equal(new Set(tight.map((c) => c.id)).size, tight.length, 'Every id is different');

  const all = ctx.docs.flatMap((d) => run({ maxTokens: 30 }, d));
  t.ok(all.length > ctx.docs.length && all.every((c) => c.tenantId && c.audience && count(c.text) <= 30), 'The lab’s own documents: every chunk is small enough and knows its owner');
  const acme = all.filter((c) => c.docId === 'acme-contract');
  t.ok(acme.length > 0 && acme.every((c) => c.tenantId === 'acme'), 'The chunks of Acme’s contract belong to Acme');
}
