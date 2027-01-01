const FIELDS = { 1: 'id', 2: 'name', 3: 'vip', 16: 'note' };

export function decode(bytes) {
  const customer = { id: 0, name: '', vip: false, note: '' };
  let at = 0;

  function take(count) {
    if (at + count > bytes.length) throw new Error('The message broke off.');
    at += count;
    return bytes.subarray(at - count, at);
  }

  function varint() {
    let value = 0;
    let factor = 1;
    for (;;) {
      const [byte] = take(1);
      value += (byte & 127) * factor;
      factor *= 128;
      if (byte < 128) return value;
    }
  }

  const readers = {
    0: varint,
    1: () => take(8),
    2: () => Buffer.from(take(varint())).toString(),
    5: () => take(4),
  };

  while (at < bytes.length) {
    const tag = varint();
    const value = readers[tag % 8]();
    const name = FIELDS[Math.floor(tag / 8)];
    if (name) customer[name] = name === 'vip' ? value !== 0 : value;
  }
  return customer;
}
