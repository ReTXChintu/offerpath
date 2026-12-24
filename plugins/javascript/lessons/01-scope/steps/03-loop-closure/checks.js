export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['scheduleAll']);
  if (!mod) return;
  const seen = [];
  mod.scheduleAll(3, (k) => seen.push(k));
  t.ok(seen.length === 0, 'Nothing is reported before the timers run', '`report` was called straight away. Keep the setTimeout: the timers should call it later.');
  await settle();
  eq(t, seen, [0, 1, 2], 'scheduleAll(3) reports 0, 1, 2', seen.every((k) => k === 3) ? 'Every timer reported 3: they all share one `i`, which is 3 once the loop ends.' : undefined);
  const more = [];
  mod.scheduleAll(5, (k) => more.push(k));
  await settle();
  eq(t, more, [0, 1, 2, 3, 4], 'scheduleAll(5) reports 0 to 4');
}
