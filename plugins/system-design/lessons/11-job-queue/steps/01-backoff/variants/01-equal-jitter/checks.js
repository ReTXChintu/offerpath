export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['backoffDelay']);
  if (!mod) return;
  const r = attempt(() => [1, 2, 3].map((a) => mod.backoffDelay(a, { random: () => 0 })));
  if (r.error) return t.fail('backoffDelay runs', `It threw: ${describeError(r.error)}`);
  eq(t, r.value, [500, 1000, 2000], 'With random 0 the wait is half the backoff: 500, 1000, 2000 ms', r.value[0] === 0 ? 'That is full jitter: it can wait 0 ms. With equal jitter half of the backoff is always waited.' : undefined);
  eq(t, [1, 2, 3].map((a) => mod.backoffDelay(a, { random: () => 0.5 })), [750, 1500, 3000], 'With random 0.5: three quarters of the backoff');
  eq(t, mod.backoffDelay(12, { random: () => 1 }), 30000, 'Capped at capMs');
  eq(t, mod.backoffDelay(3, { random: () => 0.999 }), 3998, 'Rounded down to whole ms');
}
