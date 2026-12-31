const script = `
  -- KEYS: the stock keys. ARGV: the quantities, in the same order.
  for i, key in ipairs(KEYS) do
    redis.call('DECRBY', key, ARGV[i])
  end
  return {}
`;

export async function reserve(redis, items) {
  const keys = items.map((item) => `stock:${item.sku}`);
  const quantities = items.map((item) => item.quantity);
  const missing = await redis.eval(script, keys.length, ...keys, ...quantities);
  return { ok: missing.length === 0, missing };
}
