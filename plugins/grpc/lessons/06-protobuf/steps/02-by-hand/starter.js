const VARINT = 0;
const LENGTH = 2;

export function varint(n) {
  // Right for numbers below 128 only.
  return [n];
}

const tag = (number, wireType) => varint(number * 8 + wireType);

export function encode({ id, name, vip, note }) {
  return Uint8Array.from([...tag(1, VARINT), ...varint(id)]);
}
