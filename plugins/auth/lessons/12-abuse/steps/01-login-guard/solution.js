function createCounter(limit, windowMs) {
  const entries = new Map();
  const current = (key) => {
    const entry = entries.get(key);
    if (entry && entry.endsAt <= Date.now()) entries.delete(key);
    return entries.get(key);
  };
  return {
    /** 0 when there is room, else the milliseconds to wait. */
    waitFor(key) {
      const entry = current(key);
      return entry && entry.count >= limit ? entry.endsAt - Date.now() : 0;
    },
    add(key) {
      const entry = current(key) ?? { count: 0, endsAt: Date.now() + windowMs };
      entry.count += 1;
      entries.set(key, entry);
    },
    takeBack(key) {
      const entry = current(key);
      if (entry && --entry.count <= 0) entries.delete(key);
    },
    clear: (key) => entries.delete(key),
  };
}

export function createLoginGuard({ verify, pairLimit, addressLimit, windowMs }) {
  const pairs = createCounter(pairLimit, windowMs);
  const addresses = createCounter(addressLimit, windowMs);

  return async function login({ email, password, ip }) {
    const account = String(email).trim().toLowerCase();
    const pair = JSON.stringify([ip, account]);

    const wait = Math.max(pairs.waitFor(pair), addresses.waitFor(ip));
    if (wait > 0) return { ok: false, status: 429, retryAfter: Math.ceil(wait / 1000) };

    // Counted before the slow check, with no await in between.
    pairs.add(pair);
    addresses.add(ip);

    if (!(await verify(account, password))) return { ok: false, status: 401 };
    pairs.clear(pair);
    addresses.takeBack(ip);
    return { ok: true };
  };
}
