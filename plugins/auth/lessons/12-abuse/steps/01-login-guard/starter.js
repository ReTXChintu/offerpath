export function createLoginGuard({ verify, pairLimit, addressLimit, windowMs }) {
  const failures = new Map();

  return async function login({ email, password, ip }) {
    const count = failures.get(email) ?? 0;
    if (await verify(email, password)) {
      failures.delete(email);
      return { ok: true };
    }
    if (count >= pairLimit) return { ok: false, status: 429, retryAfter: windowMs / 1000 };
    failures.set(email, count + 1);
    return { ok: false, status: 401 };
  };
}
