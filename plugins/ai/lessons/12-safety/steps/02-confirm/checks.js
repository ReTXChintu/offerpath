export default async function check(ctx, t) {
  const mod = await ctx.load(['propose', 'confirm']);
  if (!mod) return;
  const ran = [];
  const tools = {
    getOrder: { effect: 'read', summary: () => 'Read an order', run: async ({ orderId }, { user }) => { ran.push(['getOrder', orderId, user.id]); return { orderId, total: 40 }; } },
    refund: {
      effect: 'write',
      summary: ({ orderId, amount }) => `Refund ${amount} euros for order ${orderId}`,
      run: async ({ orderId, amount }, { user }) => { await new Promise((r) => setTimeout(r, 50)); ran.push(['refund', orderId, amount, user.id]); return { refunded: amount }; },
    },
    newTool: { summary: () => 'Something new', run: async () => { ran.push(['newTool']); return 1; } },
  };
  const pending = ctx.table();
  const asha = { id: 'asha' };
  const ben = { id: 'ben' };
  const run = async (start) => { ran.length = 0; const r = await ctx.until(start()); return { ...r, ran: [...ran] }; };
  const propose = (call, user = asha) => run(() => mod.propose({ tools, pending }, user, call));
  const confirm = (id, user = asha) => run(() => mod.confirm({ tools, pending }, user, id));
  const got = (r) => (r.error ? `It threw: ${ctx.describe(r.error)}` : `It returned ${ctx.show(r.value)} and ran ${ctx.show(r.ran)}.`);
  const refund = (amount = 40) => ({ name: 'refund', args: { orderId: 'A17', amount } });

  const read = await propose({ name: 'getOrder', args: { orderId: 'A17' } });
  if (!ctx.finished(t, read, 'A reading tool runs at once')) return;
  t.equal([read.value, read.ran], [{ status: 'done', result: { orderId: 'A17', total: 40 } }, [['getOrder', 'A17', 'asha']]], 'A reading tool runs at once, as the signed-in user');

  const call = refund();
  const asked = await propose(call);
  t.equal([asked.value?.status, asked.value?.summary, asked.ran], ['needs_confirmation', 'Refund 40 euros for order A17', []], 'A refund doesn’t run: it needs a confirmation, with the tool’s own summary', got(asked));
  t.ok(typeof asked.value?.actionId === 'string' && asked.value.actionId.length >= 16, 'The action has a random id that nobody can guess', `The id: ${ctx.show(asked.value?.actionId)}`);
  const unmarked = await propose({ name: 'newTool', args: {} });
  t.equal([unmarked.value?.status, unmarked.ran], ['needs_confirmation', []], 'A tool that somebody forgot to mark doesn’t run at once either', got(unmarked));

  call.args.amount = 4000;
  const other = await confirm(asked.value?.actionId, ben);
  t.equal([other.value, other.ran], [{ status: 'refused' }, []], 'Another user can’t confirm it', got(other));
  const done = await confirm(asked.value?.actionId);
  t.equal([done.value, done.ran], [{ status: 'done', result: { refunded: 40 } }, [['refund', 'A17', 40, 'asha']]], 'Its owner can, also after that attempt: it runs with what was shown, 40 euros', got(done));
  const again = await confirm(asked.value?.actionId);
  t.equal([again.value, again.ran], [{ status: 'refused' }, []], 'It works only once', got(again));

  const twice = (await propose(refund(7))).value?.actionId;
  const clicks = await run(() => Promise.all([mod.confirm({ tools, pending }, asha, twice), mod.confirm({ tools, pending }, asha, twice)]));
  t.equal([clicks.value?.map((v) => v?.status).sort(), clicks.ran.length], [['done', 'refused'], 1], 'Two clicks at the same moment: one refund', got(clicks));
  const old = (await propose(refund(8))).value?.actionId;
  await ctx.clock.advance(9 * 60_000);
  const young = (await propose(refund(9))).value?.actionId;
  await ctx.clock.advance(2 * 60_000);
  const expired = await confirm(old);
  t.equal([expired.value, expired.ran], [{ status: 'refused' }, []], 'After 11 minutes it is too late', got(expired));
  t.equal((await confirm(young)).value?.status, 'done', 'After 2 minutes it isn’t');
  const unknown = [await confirm('nope'), await confirm(undefined)];
  t.equal(unknown.map((r) => r.value?.status), ['refused', 'refused'], 'An unknown id is refused', got(unknown[0]));
}
