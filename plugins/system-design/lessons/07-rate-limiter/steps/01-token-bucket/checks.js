export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['createTokenBucket']);
  if (!mod) return;
  let time = 0;
  const now = () => time;
  const made = attempt(() => mod.createTokenBucket({ capacity: 5, refillPerSecond: 2, now }));
  if (made.error) return t.fail('createTokenBucket runs', `It threw: ${describeError(made.error)}`);
  const b = made.value;
  const burst = [1, 2, 3, 4, 5, 6].map(() => b.tryRemove());
  eq(t, burst, [true, true, true, true, true, false], 'It starts full: a burst of 5 passes, the 6th is refused');
  time = 400;
  eq(t, b.tryRemove(), false, 'After 0.4 s at 2 tokens a second there is less than one token');
  time = 500;
  eq(t, b.tryRemove(), true, 'After 0.5 s there is one token again (fractions add up)', 'At 2 tokens a second, half a second gives one token. Keep fractions of tokens.');
  eq(t, b.tryRemove(), false, '…and only one');

  // A long quiet time fills it only up to capacity.
  time = 60_500;
  const after = Array.from({ length: 8 }, () => b.tryRemove());
  eq(t, after.filter(Boolean).length, 5, 'After a minute of quiet the burst is still only 5 (capped at capacity)', `${after.filter(Boolean).length} requests passed. Without a cap, a quiet minute saves up 120 tokens: cap the tokens at capacity.`);

  // cost > 1, and a refused request takes nothing.
  time = 0;
  const c = mod.createTokenBucket({ capacity: 10, refillPerSecond: 1, now });
  eq(t, [c.tryRemove(4), c.tryRemove(4), c.tryRemove(4), c.tryRemove(2)], [true, true, false, true], 'A cost of 4 takes 4 tokens; a refused request takes none', 'After 8 tokens are used, 2 are left: a cost of 4 is refused and must not take them, so a cost of 2 still passes.');
}
