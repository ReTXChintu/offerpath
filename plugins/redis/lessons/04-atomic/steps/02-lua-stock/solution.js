const script = `
  -- KEYS: the stock keys. ARGV: the quantities, in the same order.
  local missing = {}
  for i, key in ipairs(KEYS) do
    local stock = tonumber(redis.call('GET', key) or 0)
    if stock < tonumber(ARGV[i]) then
      missing[#missing + 1] = i
    end
  end
  if #missing > 0 then
    return missing
  end
  for i, key in ipairs(KEYS) do
    redis.call('DECRBY', key, ARGV[i])
  end
  return {}
`;

export async function reserve(redis, items) {
  const keys = items.map((item) => `stock:${item.sku}`);
  const quantities = items.map((item) => item.quantity);
  const missing = await redis.eval(script, keys.length, ...keys, ...quantities);
  // Lua counts from 1.
  return { ok: missing.length === 0, missing: missing.map((position) => items[position - 1].sku) };
}
