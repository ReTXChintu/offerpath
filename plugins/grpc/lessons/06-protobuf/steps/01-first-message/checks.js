const WHOLE = ['int32', 'uint32', 'int64', 'uint64', 'sint32', 'sint64', 'fixed32', 'fixed64', 'sfixed32', 'sfixed64'];

export default async function check(ctx, t) {
  const p = await ctx.protos();
  if (!p) return;
  const order = p.messages['shop.v1.Order'];
  const item = p.messages['shop.v1.OrderItem'];
  if (!order || !item) return t.fail('The package shop.v1 has the messages Order and OrderItem', `Your messages are: ${Object.keys(p.messages).join(', ') || 'none'}.`);
  t.pass('The package shop.v1 has the messages Order and OrderItem');
  const field = (message, name) => message.fields.find((f) => f.name === name);
  const last = (type) => type?.split('.').pop();
  /** One line for each thing that is wrong with a list of fields. */
  const wrong = (message, wanted) =>
    Object.entries(wanted)
      .map(([name, [ok, what]]) => {
        const f = field(message, name);
        if (!f) return `\`${name}\` is missing`;
        return ok(f) ? null : `\`${name}\` should be ${what}, and is ${f.label ? `${f.label} ` : ''}${f.map ? `map<${f.map}, ${f.type}>` : f.type}`;
      })
      .filter(Boolean);
  const single = (f) => f.label !== 'repeated' && !f.map;

  const values = p.trees.flatMap((x) => x.items).find((i) => i.kind === 'enum' && i.name === 'OrderStatus')?.values.map((v) => v.name);
  t.ok(values?.[0] === 'ORDER_STATUS_UNSPECIFIED' && ['COOKING', 'ON_THE_WAY', 'DELIVERED'].every((s) => values.includes(`ORDER_STATUS_${s}`)), 'The enum OrderStatus has its four values, UNSPECIFIED first', values ? `It has ${values.join(', ')}.` : 'There is no enum with the name OrderStatus.');
  const a = wrong(item, { sku: [(f) => single(f) && f.type === 'string', 'a string'], quantity: [(f) => single(f) && WHOLE.includes(f.type), 'a whole number'] });
  t.ok(!a.length, 'OrderItem has `sku` and `quantity`', `${a.join('; ')}.`);
  const b = wrong(order, {
    id: [(f) => single(f) && f.type === 'string', 'a string'],
    status: [(f) => single(f) && last(f.type) === 'OrderStatus', 'an OrderStatus'],
    items: [(f) => f.label === 'repeated' && last(f.type) === 'OrderItem', 'a repeated OrderItem'],
    created_at: [(f) => single(f) && last(f.type) === 'Timestamp', 'a google.protobuf.Timestamp'],
    labels: [(f) => f.map === 'string' && f.type === 'string', 'a map from string to string'],
  });
  t.ok(!b.length, 'Order has `id`, `status`, `items`, `created_at` and `labels`', `${b.join('; ')}.`);
  const c = wrong(order, { total_cents: [(f) => single(f) && /64$/.test(f.type) && WHOLE.includes(f.type), 'a whole number of 64 bits'] });
  t.ok(!c.length, '`total_cents` is a whole number with 64 bits', `${c.join('; ')}.`);
  const [x, y] = [field(order, 'address'), field(order, 'pickup_point')];
  const both = x?.type === 'string' && y?.type === 'string' && x.oneof && x.oneof === y.oneof;
  t.ok(both, 'Either `address` or `pickup_point`: both strings are in one oneof', `${x && y ? 'Both can be set at the same time now' : 'One of the two is missing'}.`);
  if (t.results.some((r) => !r.ok)) return;

  const Order = p.type('shop.v1.Order');
  const value = {
    id: 'o-1042',
    status: 'ORDER_STATUS_ON_THE_WAY',
    items: [{ sku: 'margherita', quantity: 2 }, { sku: 'cola', quantity: 1 }],
    totalCents: '9007199254740993',
    createdAt: { seconds: '1767603600', nanos: 0 },
    labels: { channel: 'app' },
    pickupPoint: 'Main Street 1',
  };
  const bytes = Order.encode(Order.fromObject(value)).finish();
  const back = Order.toObject(Order.decode(bytes), { longs: String, enums: String });
  t.equal(back, value, 'An order survives the way through bytes and back');
  const json = Buffer.byteLength(JSON.stringify(value));
  t.info('Its size', `${bytes.length} bytes as protobuf, ${json} bytes as JSON`);
}
