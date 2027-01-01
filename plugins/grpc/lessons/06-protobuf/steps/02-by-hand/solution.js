const VARINT = 0;
const LENGTH = 2;

export function varint(n) {
  const bytes = [];
  while (n >= 128) {
    bytes.push((n & 127) | 128);
    n >>>= 7;
  }
  bytes.push(n);
  return bytes;
}

const tag = (number, wireType) => varint(number * 8 + wireType);
const numberField = (number, value) => (value ? [...tag(number, VARINT), ...varint(Number(value))] : []);

function textField(number, text) {
  if (!text) return [];
  const bytes = Buffer.from(text);
  return [...tag(number, LENGTH), ...varint(bytes.length), ...bytes];
}

export function encode({ id, name, vip, note }) {
  return Uint8Array.from([
    ...numberField(1, id),
    ...textField(2, name),
    ...numberField(3, vip),
    ...textField(16, note),
  ]);
}
