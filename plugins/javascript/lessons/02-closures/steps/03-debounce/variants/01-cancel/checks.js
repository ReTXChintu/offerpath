export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['debounce']);
  if (!mod) return;
  const saved = [];
  const save = mod.debounce((doc) => saved.push(doc), 500);
  save('a'); await advance(200); save('ab'); await advance(499);
  eq(t, saved, [], 'Nothing is saved while typing goes on');
  await advance(1);
  eq(t, saved, ['ab'], 'One save, 500 ms after the last call, with the last text');
  t.ok(typeof save.cancel === 'function', 'The debounced function has cancel()', 'Attach a cancel function to the function you return.');
  if (typeof save.cancel !== 'function') return;
  save('abc'); await advance(100); save.cancel(); await advance(1000);
  eq(t, saved, ['ab'], 'cancel() drops the pending save');
  save('abcd'); await advance(600);
  eq(t, saved, ['ab', 'abcd'], 'It works again after cancel()');
}
