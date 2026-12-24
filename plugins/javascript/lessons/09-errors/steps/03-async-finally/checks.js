export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['loadWithSpinner']);
  if (!mod) return;
  const ui = { loading: false, error: 'old', data: null };
  let during = null;
  const ok = await attemptAsync(() => mod.loadWithSpinner(ui, () => { during = ui.loading; return new Promise((r) => setTimeout(() => r(['a', 'b']), 50)); }));
  eq(t, during, true, 'loading is true while it loads');
  eq(t, [ok.value, ui.data, ui.loading, ui.error], [['a', 'b'], ['a', 'b'], false, null], 'Success: returns the data, stores it, loading off, error cleared');
  const ui2 = { loading: false, error: null, data: null };
  const bad = await attemptAsync(() => mod.loadWithSpinner(ui2, () => new Promise((_, no) => setTimeout(() => no(new Error('Network down')), 20))));
  t.ok(!bad.error, 'A failure does not reject', bad.error ? `It rejected with ${show(bad.error)}. Catch the error inside.` : '');
  eq(t, bad.value, null, 'A failure returns null');
  eq(t, ui2.error, 'Network down', 'ui.error holds the message');
  eq(t, ui2.loading, false, 'loading is off after a failure', 'The spinner stays on after an error. Turn loading off in the block that always runs.');
}
