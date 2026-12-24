export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['makeSettings']);
  if (!mod) return;
  const defaults = { theme: 'dark', pageSize: 20 };
  const s = mod.makeSettings(defaults);
  eq(t, s, { theme: 'dark', pageSize: 20 }, 'It has the same keys and values');
  t.ok(s !== defaults, 'It is a new object', 'You returned `defaults` itself. Return a copy, so the caller keeps their own object.');
  t.ok(Object.isFrozen(s), 'The copy is frozen', 'The returned object can still be changed. Freeze it.');
  const write = attempt(() => { 'use strict'; s.theme = 'light'; });
  t.ok(write.error instanceof TypeError, 'Writing to it throws a TypeError', 'Writing to the result did not throw. In strict mode, a write to a frozen object throws.');
  t.ok(!Object.isFrozen(defaults) && defaults.theme === 'dark', '`defaults` is still writable', '`defaults` was frozen or changed too. Freeze only the copy.');
}
