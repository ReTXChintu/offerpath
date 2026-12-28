export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['flow']);
  if (!mod) return;
  const f = mod.flow || {};
  const order = Array.isArray(f.order) ? f.order.map((x) => String(x).trim().toLowerCase()) : [];
  const want = ['a', 'c', 'e', 'f', 'b', 'd'];
  t.ok(order.length === 6 && want.every((x) => order.includes(x)), 'All six steps are there, once each', `Got ${show(f.order)}. Use each letter a to f once.`);
  const before = (x, y) => order.indexOf(x) >= 0 && order.indexOf(x) < order.indexOf(y);
  t.ok(before('c', 'e'), 'The API checks and signs before anything is uploaded', 'The client needs the pre-signed URLs from the API (c) before it can upload (e).');
  t.ok(before('e', 'f'), 'The storage event comes after the upload is complete');
  t.ok(before('b', 'd'), 'The file is scanned before it is marked ready', 'Never serve a file before the scan: the scan (b) comes before ready (d).');
  if (order.length === 6) eq(t, order, want, 'The whole flow is in order', 'Not yet. For each step, ask what must already have happened before it can start.');
  why(t, f.why, [['memory', 'bandwidth', 'load', 'slow', 'time', 'scale', 'cpu', 'connection', 'busy', 'tie up', 'block']], 'The reason names the cost to the API servers', ['their memory, bandwidth or time']);
}
