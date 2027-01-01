const ROWS = 2000;
// Long enough that the whole export is far more than what fits into HTTP/2's window and the system's buffers.
const ADDRESS = `A street with a rather long name 17, 10115 Berlin. ${'Ring twice. '.repeat(25)}`;

export default async function check(ctx, t) {
  const mod = await ctx.load(['createHandlers']);
  if (!mod) return;
  /** A table behind a cursor: how many rows were read, and whether it was closed. */
  const table = ({ failAt = Infinity } = {}) => {
    const cursor = { read: 0, open: 0 };
    return {
      cursor,
      async *rows() {
        cursor.open += 1;
        try {
          for (let i = 1; i <= ROWS; i++) {
            if (i === failAt) throw new Error('cursor id 77 not found on 10.0.3.7');
            // A batch of 100 rows takes a millisecond.
            if (i % 100 === 1) await new Promise((resolve) => setTimeout(resolve, 1));
            cursor.read = i;
            yield { id: `o${i}`, customer: `Customer ${i}`, address: ADDRESS };
          }
        } finally {
          cursor.open -= 1;
        }
      },
    };
  };
  const serve = async (store) => {
    const { port } = await ctx.rpc({ 'shop.v1.Orders': mod.createHandlers(store) });
    return ctx.client('shop.v1.Orders', port);
  };

  const a = table();
  const client = await serve(a);
  const all = client.open('ExportOrders', {});
  await ctx.until(all.ended);
  const ids = all.data().map((o) => o.id);
  t.equal([ids.length, ids[0], ids.at(-1), all.status?.code], [ROWS, 'o1', `o${ROWS}`, 'OK'], `A client that reads gets all ${ROWS} rows in order, then OK`, `It got ${ids.length} rows, and the stream ${all.status ? `ended with ${all.status.code}` : 'never ended'}.`);

  const b = table();
  const slow = (await serve(b)).open('ExportOrders', {});
  slow.pause();
  await ctx.advance(5000);
  const read = b.cursor.read;
  t.ok(read > 0 && read < ROWS / 2, 'A client that doesn’t read: the database isn’t read to the end either', `${read} of ${ROWS} rows were read, and they all sit in your server’s memory now. \`write\` told you to wait.`);
  slow.resume();
  await ctx.until(slow.ended);
  t.equal([slow.messages.length, slow.status?.code], [ROWS, 'OK'], 'It reads again: the rest comes, and nothing is missing', `It got ${slow.messages.length} rows, and the stream ${slow.status ? `ended with ${slow.status.code}` : 'never ended'}.`);

  const c = table();
  const left = (await serve(c)).open('ExportOrders', {});
  left.pause();
  await ctx.advance(1000);
  const before = c.cursor.read;
  left.cancel();
  await ctx.advance(1000);
  t.equal(c.cursor.open, 0, 'The client leaves while you wait: the cursor is closed', 'The loop still waits for a `drain` that will never come, with an open cursor.');
  t.ok(c.cursor.read - before <= 1, 'And no more rows are read for nobody', `${c.cursor.read - before} more rows were read after the client had left.`);

  const d = table({ failAt: 250 });
  const broken = (await serve(d)).open('ExportOrders', {}, { deadlineMs: 10_000 });
  await ctx.until(broken.ended);
  t.equal([broken.status?.code, broken.status?.details], ['INTERNAL', 'The export broke off.'], 'Reading fails in the middle: INTERNAL, without the reason', `It ended with ${broken.status?.code}: ${broken.status?.details}. Without an error status a client would take half an export for a whole one.`);
}
