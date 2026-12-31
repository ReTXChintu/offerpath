const NOW = Date.parse('2026-01-05T12:00:00Z');

export default async function check(ctx, t) {
  const requests = [];
  const exceptions = [];
  let n = 0;
  /** One operation: its requests ([name, success]) and the exceptions in it. */
  const operation = (hours, list, types) => {
    const operation_Id = `op-${++n}`;
    const timestamp = new Date(NOW - hours * 3_600_000).toISOString();
    for (const [name, success] of list) requests.push({ timestamp, name, success, resultCode: success ? '200' : '500', duration: 80, itemCount: 1, operation_Id });
    for (const type of types) exceptions.push({ timestamp, type, outerMessage: 'It failed', operation_Id });
  };
  for (let i = 0; i < 6; i++) operation(1 + i, [['GET /files', true], ['POST /process', false]], ['TimeoutError', 'TimeoutError', 'TimeoutError']);
  for (let i = 0; i < 4; i++) operation(2 + i, [['GET /files', false], ['POST /process', false]], ['RestError']);
  for (let i = 0; i < 2; i++) operation(3, [['GET /files', false]], ['TypeError', 'TypeError']);
  // Caught and answered with 200; too old; failed without an exception.
  for (let i = 0; i < 9; i++) operation(4, [['GET /files', true]], ['RestError']);
  for (let i = 0; i < 9; i++) operation(30, [['GET /files', false]], ['RangeError']);
  for (let i = 0; i < 3; i++) operation(5, [['POST /files', false]], []);
  const result = ctx.kql({ requests, exceptions }, NOW);
  if (!result) return;
  const columns = Object.keys(result[0] ?? {}).sort();
  if (!t.equal(columns, ['name', 'operations', 'type'], 'The columns are name, type and operations', `The columns are ${columns.join(', ') || 'none: there are no rows'}.`)) return;
  const get = (name, type) => result.find((r) => r.name === name && r.type === type)?.operations;
  t.ok(!result.some((r) => r.type === 'RangeError'), 'Only the last 24 hours count', 'The RangeErrors are 30 hours old.');
  t.equal(get('GET /files', 'TimeoutError'), undefined, 'A request that succeeded is not in the result', 'GET /files succeeded in the operations with the TimeoutError; only POST /process failed there.');
  t.equal(get('POST /process', 'TimeoutError'), 6, 'An operation with three exceptions counts once', `POST /process with TimeoutError happened in 6 operations; your query says ${get('POST /process', 'TimeoutError') ?? 'nothing about it'}.`);
  t.equal([get('GET /files', 'RestError'), get('POST /process', 'RestError')], [4, 4], 'When two requests of one operation failed, both are shown', `Both failed in 4 operations with a RestError; your query says ${get('GET /files', 'RestError') ?? 'nothing'} and ${get('POST /process', 'RestError') ?? 'nothing'}. What does a join without a kind do with the left side?`);
  t.equal(get('GET /files', 'TypeError'), 2, 'GET /files failed twice with a TypeError');
  t.equal(result.length, 4, 'There are four rows and no more');
  const numbers = result.map((r) => r.operations);
  t.equal(numbers, [...numbers].sort((a, b) => b - a), 'Most operations first');
}
