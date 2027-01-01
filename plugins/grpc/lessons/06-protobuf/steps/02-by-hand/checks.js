import protobuf from 'protobufjs';

const { root } = protobuf.parse('syntax = "proto3"; message Customer { uint32 id = 1; string name = 2; bool vip = 3; string note = 16; }');
const Customer = root.lookupType('Customer');
const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join(' ') || '(nothing)';
const short = (text) => (text.length > 75 ? `${text.slice(0, 75)}…` : text);

export default async function check(ctx, t) {
  const mod = await ctx.load(['varint', 'encode']);
  if (!mod) return;
  const attempt = (fn) => {
    try {
      return [...fn()];
    } catch (e) {
      return ctx.describe(e);
    }
  };
  const numbers = (list) => list.map((n) => attempt(() => mod.varint(n)));
  t.equal(numbers([0, 1, 127]), [[0], [1], [127]], 'varint: 0, 1 and 127 are one byte');
  t.equal(attempt(() => mod.varint(300)), [0xac, 0x02], 'varint: 300 is AC 02, as in the example');
  t.equal(numbers([128, 16_384]), [[0x80, 0x01], [0x80, 0x80, 0x01]], 'varint: 128 needs two bytes, 16384 three');
  t.equal(numbers([2_147_483_648, 4_294_967_295]), [[0x80, 0x80, 0x80, 0x80, 0x08], [0xff, 0xff, 0xff, 0xff, 0x0f]], 'varint: numbers above two billion still work', `For 2147483648 and 4294967295 you gave ${ctx.show(numbers([2_147_483_648, 4_294_967_295]))}. Bit operators see these as negative numbers.`);

  /** Your bytes next to the ones of the real library. */
  const same = (value, label, why) => {
    const mine = attempt(() => mod.encode(value));
    const real = [...Customer.encode(Customer.fromObject(value)).finish()];
    if (typeof mine === 'string') return t.fail(label, mine);
    let read;
    try {
      read = ctx.show(Customer.toObject(Customer.decode(Uint8Array.from(mine))));
    } catch (e) {
      read = `an error: ${e.message}`;
    }
    return t.ok(hex(mine) === hex(real), label, `Your bytes: ${short(hex(mine))}. Right is: ${short(hex(real))}. protobufjs reads yours as ${short(read)}.${why ? ` ${why}` : ''}`);
  };
  same({ id: 150 }, 'encode: { id: 150 } is 08 96 01');
  same({ id: 7, name: 'Ana', vip: true }, 'encode: a number, a text and a bool, one after the other');
  same({ id: 7, name: 'Zoë 🍕' }, 'encode: letters with more than one byte', 'The length counts bytes, not letters.');
  same({ name: 'x'.repeat(200) }, 'encode: a text of 200 bytes', 'The length is a varint too.');
  same({ id: 1, note: 'Ring twice' }, 'encode: field 16 needs a tag of two bytes');
  const empty = [{ id: 0, name: '', vip: false, note: '' }, {}].map((v) => attempt(() => mod.encode(v)));
  t.equal(empty, [[], []], 'encode: default values and missing ones are not written at all', `For a customer with only default values you wrote ${empty.map((e) => (typeof e === 'string' ? e : hex(e))).join(' and ')}.`);
}
