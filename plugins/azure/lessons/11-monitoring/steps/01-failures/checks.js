const NOW = Date.parse('2026-01-05T12:00:00Z');
const ago = (minutes) => new Date(NOW - minutes * 60_000).toISOString();

function rows() {
  const out = [];
  const add = (name, n, minutes, make) => {
    for (let i = 0; i < n; i++) out.push({ timestamp: ago(minutes(i)), name, resultCode: '200', success: true, duration: 50, itemCount: 1, operation_Id: `${name}-${out.length}`, ...make(i) });
  };
  const bad = (code) => ({ success: false, resultCode: code });
  add('GET /files', 40, (i) => i + 1, (i) => ({ duration: 20 + i, itemCount: 10, ...(i % 20 === 7 ? bad('500') : {}) }));
  add('POST /files', 20, (i) => 2 * i + 1, (i) => ({ duration: 100 * (i + 1), itemCount: 2, ...(i < 14 ? bad('503') : {}) }));
  add('GET /health', 30, (i) => i + 1, () => ({ duration: 2, itemCount: 100 }));
  add('DELETE /files', 4, (i) => i + 1, (i) => (i ? { duration: 30 + i } : { duration: 900, ...bad('500') }));
  // Yesterday's outage is over.
  add('GET /files', 60, () => 1500, () => ({ duration: 9000, itemCount: 10, ...bad('500') }));
  add('GET /reports', 5, (i) => 70 + i, () => bad('500'));
  return out;
}

export default async function check(ctx, t) {
  const requests = rows();
  const result = ctx.kql({ requests }, NOW);
  if (!result) return;
  const expected = [
    { name: 'POST /files', total: 40, failed: 28, p95: 1900 },
    { name: 'GET /files', total: 400, failed: 20, p95: 57 },
    { name: 'DELETE /files', total: 4, failed: 1, p95: 900 },
  ];
  const columns = Object.keys(result[0] ?? {});
  if (!t.equal([...columns].sort(), ['failed', 'name', 'p95', 'total'], 'The columns are name, total, failed and p95', `The columns are ${columns.join(', ') || 'none: there are no rows'}.`)) return;
  const by = Object.fromEntries(result.map((r) => [r.name, r]));
  t.ok(!by['GET /reports'], 'Only the last hour counts', 'GET /reports failed 70 minutes ago, not in the last hour.');
  t.ok(!by['GET /health'], 'An operation without a failure is not shown', 'GET /health has not failed.');
  const column = (c) => Object.fromEntries(expected.map((e) => [e.name, by[e.name]?.[c]]));
  const want = (c) => Object.fromEntries(expected.map((e) => [e.name, e[c]]));
  t.equal(column('total'), want('total'), 'total is the number of requests that happened', `Expected ${ctx.show(want('total'))}, got ${ctx.show(column('total'))}. A stored row stands for itemCount requests, and good requests count too.`);
  t.equal(column('failed'), want('failed'), 'failed is the number of failures that happened', `Expected ${ctx.show(want('failed'))}, got ${ctx.show(column('failed'))}.`);
  t.equal(column('p95'), want('p95'), 'p95 is the 95th percentile of the duration', `Expected ${ctx.show(want('p95'))}, got ${ctx.show(column('p95'))}.`);
  t.equal(result.map((r) => r.name), expected.map((r) => r.name), 'The operation with the most failures comes first');
}
