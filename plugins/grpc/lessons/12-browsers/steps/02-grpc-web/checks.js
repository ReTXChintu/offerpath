import protobuf from 'protobufjs';

const Order = protobuf.parse('syntax = "proto3"; message Order { string id = 1; string status = 2; }').root.lookupType('Order');

export default async function check(ctx, t) {
  const mod = await ctx.load(['readGrpcWeb']);
  if (!mod) return;
  const frame = (flags, bytes) => {
    const head = Buffer.alloc(5);
    head[0] = flags;
    head.writeUInt32BE(bytes.length, 1);
    return Buffer.concat([head, bytes]);
  };
  const message = (order) => frame(0, Buffer.from(Order.encode(Order.fromObject(order)).finish()));
  const trailers = (text) => frame(0x80, Buffer.from(text));
  /** Sends the bytes in pieces of `size`; what came out, and when the first message did. */
  const read = async (bytes, size = bytes.length) => {
    const out = [];
    let sent = 0;
    let firstAt = null;
    const body = (async function* () {
      for (let i = 0; i < bytes.length; i += size) {
        sent += 1;
        yield new Uint8Array(bytes.subarray(i, i + size));
      }
    })();
    const r = await ctx.until(
      (async () => {
        for await (const m of mod.readGrpcWeb(body)) {
          firstAt ??= sent;
          try {
            out.push(Order.toObject(Order.decode(m)));
          } catch (e) {
            out.push(`not a message (${e.message})`);
          }
        }
      })(),
    );
    return { out, firstAt, error: r.error, stuck: r.stuck };
  };
  const said = (r) => (r.error ? `${r.error.code}: ${r.error.message}` : 'no error');

  const one = { id: 'o1', status: 'COOKING' };
  const two = { id: 'o1', status: 'ON_THE_WAY' };
  const ok = trailers('grpc-status:0\r\n');
  const whole = Buffer.concat([message(one), message(two), ok]);
  const a = await read(whole);
  t.equal([a.out, said(a)], [[one, two], 'no error'], 'Two messages and the trailers in one chunk: two messages come out');
  const b = await read(whole, 1);
  t.equal([b.out, said(b)], [[one, two], 'no error'], 'The network cuts after every single byte: the result is the same');
  t.ok(b.firstAt === message(one).length, 'Each message comes out as soon as it is complete', `The first message is complete after ${message(one).length} bytes, and came out after ${b.firstAt}.`);
  const big = { id: 'x'.repeat(70_000), status: 'COOKING' };
  const c = await read(Buffer.concat([message(big), ok]), 1000);
  t.ok(c.out.length === 1 && c.out[0].id?.length === 70_000, 'A message of 70,000 bytes: all four bytes of the length count', `${c.out.length} message(s) came out.`);
  const d = await read(Buffer.concat([message({}), message(one), ok]), 3);
  t.equal(d.out, [{}, one], 'An empty message is a message too');

  const e = await read(Buffer.concat([message(one), trailers('grpc-status:5\r\ngrpc-message:There is no order o9%2C really: 100%25\r\n')]), 7);
  t.equal([e.out, said(e)], [[one], '5: There is no order o9, really: 100%'], 'Status 5 after the first message: the message comes, then an error with the code and the text');
  const f = await read(trailers('grpc-message: not today\r\ngrpc-status: 7\r\n'));
  t.equal([f.out, said(f)], [[], '7: not today'], 'The lines may come in another order, with a space after the colon');
  const g = await read(whole.subarray(0, whole.length - ok.length));
  t.equal([g.out, g.error?.code], [[one, two], 14], 'No trailers at the end: the answer broke off, code 14', 'Both messages arrived. But is that all? Only the status can say so.');
  const h = await read(whole.subarray(0, 12));
  t.equal([h.out, h.error?.code], [[], 14], 'It breaks off in the middle of a message: code 14, and no half message');
}
