import protobuf from 'protobufjs';

const { root } = protobuf.parse(`syntax = "proto3";
message Customer { uint32 id = 1; string name = 2; bool vip = 3; string note = 16; }
message Newer { fixed64 stamp = 4; uint32 id = 1; string city = 5; fixed32 zone = 6; string name = 2; uint64 points = 200; string note = 16; }`);
const bytesOf = (type, value) => {
  const T = root.lookupType(type);
  return new Uint8Array(T.encode(T.fromObject(value)).finish());
};

export default async function check(ctx, t) {
  const mod = await ctx.load(['decode']);
  if (!mod) return;
  const read = (bytes) => {
    try {
      return mod.decode(bytes);
    } catch (e) {
      return ctx.describe(e);
    }
  };
  const empty = { id: 0, name: '', vip: false, note: '' };
  const same = (value, label) => t.equal(read(bytesOf('Customer', value)), { ...empty, ...value }, label);
  same({ id: 7 }, 'An id below 128');
  same({ id: 300 }, 'The id 300: two bytes');
  same({ id: 4_294_967_295 }, 'The largest uint32');
  same({ id: 7, name: 'Zoë 🍕', vip: true, note: 'x'.repeat(300) }, 'All four fields, with letters of several bytes and a long note');
  t.equal(read(new Uint8Array()), empty, 'No bytes at all: every field has its default');
  t.equal(read(new Uint8Array([0x12, 3, 65, 110, 97, 8, 5])), { ...empty, id: 5, name: 'Ana' }, 'The fields in another order');
  const newer = bytesOf('Newer', { stamp: 9, id: 7, city: 'Berlin', zone: 3, name: 'Ana', points: 123_456, note: 'hi' });
  t.equal(read(newer), { ...empty, id: 7, name: 'Ana', note: 'hi' }, 'A newer message with four unknown fields: they are skipped');
  const whole = bytesOf('Customer', { id: 300, name: 'Ana' });
  const cut = [whole.subarray(0, 2), whole.subarray(0, whole.length - 1)].map((b) => {
    try {
      return mod.decode(b);
    } catch (e) {
      return e instanceof Error;
    }
  });
  t.equal(cut, [true, true], 'The bytes end inside a number or a text: it throws', `For two broken messages you returned ${ctx.show(cut)}.`);
}
