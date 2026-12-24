export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['parseQuery']);
  if (!mod) return;
  const q = { page: 2, status: 'open', sort: { field: 'title' } };
  const before = structuredClone(q);
  const r = attempt(() => mod.parseQuery(q));
  if (r.error) t.fail('It works when some keys are missing', `It threw: ${describeError(r.error)}`);
  else eq(t, r.value, { page: 2, pageSize: 20, field: 'title', dir: 'desc', filters: { status: 'open' } }, 'The example gives the expected result');
  t.ok(same(q, before), 'query is not changed');
  const none = attempt(() => mod.parseQuery());
  eq(t, none.error ? `It threw: ${none.error.message}` : none.value, { page: 1, pageSize: 20, field: 'createdAt', dir: 'desc', filters: {} }, 'A missing query gives every default', none.error ? 'parseQuery() with no argument threw. Give the whole parameter a default.' : undefined);
  const full = mod.parseQuery({ page: 3, pageSize: 50, sort: { field: 'amount', dir: 'asc' }, owner: 'me', tag: 'x' });
  eq(t, full, { page: 3, pageSize: 50, field: 'amount', dir: 'asc', filters: { owner: 'me', tag: 'x' } }, 'Given values win over defaults, and filters hold the rest');
}
