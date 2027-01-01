export function varint(n) {
  const low = n % 128;
  return n < 128 ? [n] : [low + 128, ...varint(Math.floor(n / 128))];
}

export function encode(customer) {
  const out = [];
  const number = (field, value) => {
    if (value) out.push(...varint(field << 3), ...varint(Number(value)));
  };
  const text = (field, value = '') => {
    const bytes = new TextEncoder().encode(value);
    if (bytes.length) out.push(...varint((field << 3) | 2), ...varint(bytes.length), ...bytes);
  };
  number(1, customer.id);
  text(2, customer.name);
  number(3, customer.vip);
  text(16, customer.note);
  return Buffer.from(out);
}
