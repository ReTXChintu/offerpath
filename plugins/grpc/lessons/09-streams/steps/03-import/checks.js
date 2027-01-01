export default async function check(ctx, t) {
  const mod = await ctx.load(['createHandlers']);
  if (!mod) return;
  const saved = [];
  let broken = false;
  const store = {
    async saveAll(rows) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      if (broken) throw new Error('deadlock detected, process 4711');
      saved.push(rows.map(({ sku, quantity }) => ({ sku, quantity })));
    },
  };
  const { port } = await ctx.rpc({ 'shop.v1.Stock': mod.createHandlers(store) });
  const client = await ctx.client('shop.v1.Stock', port);
  /** Sends the rows and ends; returns the reply or the error's code. */
  const upload = async (rows, total = rows.length) => {
    const call = client.open('ImportItems', undefined, { deadlineMs: 5000 });
    for (const item of rows) call.write({ item });
    if (total !== null) call.write({ total });
    call.end();
    await ctx.until(call.ended);
    return call.status.code === 'OK' ? call.value : `${call.status.code}: ${call.status.details}`;
  };

  const good = [{ sku: 'flour', quantity: 20 }, { sku: 'tomato', quantity: 50 }, { sku: 'basil', quantity: 5 }];
  t.equal(await upload(good), { imported: 3, rejected: [] }, 'Three good rows: one reply at the end');
  t.equal(saved, [good], 'They are saved together, in one saveAll', `saveAll was called ${saved.length} time(s).`);
  saved.length = 0;
  const mixed = await upload([{ sku: 'flour', quantity: 1 }, { sku: '', quantity: 4 }, { sku: 'salt', quantity: 2 }, { sku: 'oil', quantity: 0 }, { sku: 'yeast', quantity: -3 }]);
  t.equal(mixed, { imported: 2, rejected: [2, 4, 5] }, 'Two good rows and three bad ones: the positions of the bad ones are in the reply');
  t.equal(saved, [[{ sku: 'flour', quantity: 1 }, { sku: 'salt', quantity: 2 }]], 'Only the good ones are saved');

  saved.length = 0;
  const nothing = [await upload([]), await upload([{ sku: '', quantity: 1 }])];
  t.ok(nothing.every((r) => /^INVALID_ARGUMENT/.test(r)) && !saved.length, 'No row, or only bad ones: INVALID_ARGUMENT, and nothing is saved', `The answers were ${ctx.show(nothing)}, and saveAll was called ${saved.length} time(s).`);

  const wrong = [await upload(good, null), await upload(good, 4)];
  t.ok(wrong.every((r) => /^INVALID_ARGUMENT/.test(r)) && !saved.length, 'The total is missing, or doesn’t fit: INVALID_ARGUMENT, and nothing is saved', `The answers were ${ctx.show(wrong)}, and saveAll was called ${saved.length} time(s).`);

  const left = client.open('ImportItems');
  good.forEach((row) => left.write({ item: row }));
  await ctx.advance(200);
  left.cancel();
  await ctx.advance(500);
  t.equal(saved, [], 'The client cancels after three rows: nothing is saved', 'It had not finished. In grpc-js `end` comes here too. Now there is half an import, and nobody knows which half.');
  const line = await ctx.line(port);
  const phone = await ctx.client('shop.v1.Stock', line.port);
  const lost = phone.open('ImportItems');
  good.forEach((row) => lost.write({ item: row }));
  await ctx.advance(200);
  line.down();
  await ctx.advance(500);
  t.equal(saved, [], 'The connection breaks after three rows: nothing is saved');

  broken = true;
  t.equal(await upload(good), 'INTERNAL: The items were not saved.', 'Saving fails: INTERNAL, without the internal reason');
}
