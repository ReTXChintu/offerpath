import protobuf from 'protobufjs';

const V1 = `syntax = "proto3"; package shop.v1;
enum OrderStatus { ORDER_STATUS_UNSPECIFIED = 0; ORDER_STATUS_COOKING = 1; ORDER_STATUS_ON_THE_WAY = 2; ORDER_STATUS_DELIVERED = 3; }
message Order { string id = 1; string name = 2; string phone = 3; double price = 4; OrderStatus status = 5; }`;
const Old = protobuf.parse(V1).root.lookupType('shop.v1.Order');
const OPTIONS = { longs: String, enums: String };

export default async function check(ctx, t) {
  const p = await ctx.protos();
  if (!p) return;
  const New = p.type('shop.v1.Order');
  const order = p.messages['shop.v1.Order'];
  if (!New) return t.fail('The message shop.v1.Order is there', 'Keep the package and the name: another name is another message.');
  const field = (name) => order.fields.find((f) => f.name === name);
  const read = (Type, bytes) => {
    try {
      return Type.toObject(Type.decode(bytes), OPTIONS);
    } catch (e) {
      return `an error: ${e.message}`;
    }
  };

  const written = Old.encode(Old.fromObject({ id: 'o1', name: 'Ana', phone: '+44 20 7946 0000', price: 12.5, status: 2 })).finish();
  const now = read(New, written);
  t.equal([now.id, now.customerName, now.status], ['o1', 'Ana', 'ORDER_STATUS_ON_THE_WAY'], 'New code reads an old message: id, customer name and status are right', `From an order of the old app the new code reads ${ctx.show(now)}.`);
  t.equal(now.price, 12.5, 'It still reads the old price');
  t.ok(!JSON.stringify(now).includes('7946'), 'The phone number of an old message doesn’t turn up in another field', `The new code reads ${ctx.show(now)}. A field has taken the number 3.`);

  const wanted = { courier_note: ['string'], price_cents: ['int64', 'uint64', 'sint64', 'fixed64', 'sfixed64'] };
  for (const [name, types] of Object.entries(wanted)) t.ok(types.includes(field(name)?.type), `\`${name}\` is there, with a fitting type`, field(name) ? `Its type is ${field(name).type}.` : 'There is no such field.');
  const value = { id: 'o2', customerName: 'Ben', price: 9, priceCents: '900', courierNote: 'Ring twice', status: 'ORDER_STATUS_ON_THE_WAY' };
  let then = 'nothing: your schema can’t write it';
  try {
    then = read(Old, New.encode(New.fromObject(value)).finish());
  } catch {
    /* said in the message */
  }
  t.equal(then, { id: 'o2', name: 'Ben', price: 9, status: 'ORDER_STATUS_ON_THE_WAY' }, 'An old app reads a new message as before', `The old app reads ${ctx.show(then)}.`);

  t.ok(!field('phone') && order.reserved.some((r) => r.from <= 3 && r.to >= 3), 'The number of `phone` is reserved', field('phone') ? '`phone` is still there.' : 'Somebody will take number 3 for something else in a year, and old messages will be read wrongly.');
  t.ok(order.reservedNames.some((r) => r.name === 'phone'), 'So is the name `phone`', 'The name is used in JSON and in logs. Reserve it as well.');
  t.ok(field('price')?.deprecated === true, '`price` is marked as deprecated', 'Then everybody who uses it gets a warning from their compiler or editor.');
  const status = p.trees.flatMap((x) => x.items).find((i) => i.name === 'OrderStatus');
  const numbers = Object.fromEntries((status?.values ?? []).map((v) => [v.name.replace('ORDER_STATUS_', ''), v.number]));
  const { CANCELLED, ...before } = numbers;
  t.ok(CANCELLED > 3 && ctx.show(before) === ctx.show({ UNSPECIFIED: 0, COOKING: 1, ON_THE_WAY: 2, DELIVERED: 3 }), 'ORDER_STATUS_CANCELLED has a new number, and the others keep theirs', `The values are ${ctx.show(numbers)}.`);
}
