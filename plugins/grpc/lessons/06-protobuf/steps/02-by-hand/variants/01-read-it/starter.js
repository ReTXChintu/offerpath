export function decode(bytes) {
  const customer = { id: 0, name: '', vip: false, note: '' };
  // Right for an id below 128, and nothing else.
  if (bytes[0] === 8) customer.id = bytes[1];
  return customer;
}
