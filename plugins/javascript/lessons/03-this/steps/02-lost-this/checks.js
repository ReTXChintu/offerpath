export default async function check(ctx, t) {
  const timers = catchingTimers();
  const mod = loadOrFail(ctx, t, ['Clicker'], timers.scope);
  if (!mod) return;
  const c = new mod.Clicker();
  const click = c.click;
  const first = attempt(() => click());
  t.ok(!first.error, 'A detached click() works', first.error ? `It threw: ${first.error.message}. The function lost its this; bind it to the instance, or make it an arrow class field.` : '');
  const second = attempt(() => click());
  eq(t, [first.value, second.value, c.count], [1, 2, 2], 'It counts on the right instance');
  const other = new mod.Clicker();
  eq(t, other.count, 0, 'Each Clicker has its own count');
  const auto = new mod.Clicker();
  auto.startAuto(3);
  await advance(150);
  eq(t, auto.count, 1, 'One click after 100 ms', timers.errors.length ? `The timer callback threw: ${timers.errors[0].message}. Inside a plain function callback, this is undefined; use an arrow function.` : undefined);
  await advance(200);
  eq(t, auto.count, 3, 'Three clicks after 300 ms');
  t.ok(timers.errors.length === 0, 'No timer callback throws', timers.errors.length ? `A timer callback threw: ${timers.errors[0].message}.` : '');
}
