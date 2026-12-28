export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['createLimiter']);
  if (!mod) return;
  let time = 0;
  const made = attempt(() => mod.createLimiter({ limit: 3, windowMs: 1000, now: () => time }));
  if (made.error) return t.fail('createLimiter runs', `It threw: ${describeError(made.error)}`);
  const lim = made.value;
  eq(t, [1, 2, 3, 4].map(() => lim.allow('asha')), [true, true, true, false], '3 requests pass, the 4th in the same second is refused');
  eq(t, lim.allow('ravi'), true, 'Each user has their own window');

  // The edge burst a fixed window lets through.
  time = 0;
  const edge = mod.createLimiter({ limit: 3, windowMs: 1000, now: () => time });
  time = 990;
  const a = [edge.allow('u'), edge.allow('u'), edge.allow('u')];
  time = 1010;
  const b = [edge.allow('u'), edge.allow('u'), edge.allow('u')];
  eq(t, [...a, ...b].filter(Boolean).length, 3, 'No double burst at the window edge (3 at 0.99 s, then 3 at 1.01 s)', `${[...a, ...b].filter(Boolean).length} of 6 passed within 20 ms. A fixed window resets at 1.0 s; count the requests in the last 1,000 ms instead.`);
  time = 1990;
  eq(t, edge.allow('u'), true, 'Exactly windowMs later, the old requests no longer count', 'The first three were at 990 ms; at 1,990 ms they are exactly 1,000 ms old and leave the window.');

  // Refused requests are not recorded.
  time = 0;
  const r = mod.createLimiter({ limit: 2, windowMs: 1000, now: () => time });
  r.allow('x'); r.allow('x');
  time = 500; r.allow('x'); r.allow('x'); r.allow('x');
  time = 1000;
  eq(t, r.allow('x'), true, 'Refused requests don\'t count against the user later', 'At 1,000 ms the two allowed requests from 0 ms have left the window. Refused requests at 500 ms should not have been recorded.');
}
