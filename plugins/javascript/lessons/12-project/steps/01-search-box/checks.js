export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['createSearchBox']);
  if (!mod) return;
  const calls = [];
  const shown = [];
  const api = (q) => { calls.push(q); return new Promise((r) => setTimeout(() => r([`${q} result`]), 50)); };
  const box = mod.createSearchBox({ api, onResults: (r) => shown.push(r), wait: 300 });
  for (const text of ['r', 're', 'rea', 'react ']) { box.type(text); await advance(100); }
  t.ok(calls.length === 0, 'No API call while typing', `The API was called ${calls.length} time(s) during typing. Debounce type.`);
  await advance(1000);
  eq(t, calls, ['react'], 'One API call, for the trimmed last text', calls.length > 1 ? 'Each key press reached the API. Only the last text of a burst should.' : undefined);
  eq(t, shown, [['react result']], 'The results reach onResults');
  box.type('vue'); await advance(1000);
  box.type('react'); await advance(1000);
  eq(t, calls, ['react', 'vue'], 'A repeated query comes from the cache', calls.length > 2 ? 'The API was called again for "react". Keep results in a Map and answer from it.' : undefined);
  eq(t, shown.at(-1), ['react result'], 'Cached results reach onResults too');
  box.type('   '); await advance(1000);
  eq(t, shown.at(-1), [], 'An empty query shows [] without calling the API');
  eq(t, calls.length, 2, 'The empty query did not call the API');
  const other = [];
  const box2 = mod.createSearchBox({ api: (q) => { other.push(q); return Promise.resolve([]); }, onResults: () => {}, wait: 100 });
  box2.type('react'); await advance(500);
  eq(t, other, ['react'], 'Two boxes do not share a cache');
  const quick = [];
  const box3 = mod.createSearchBox({ api: (q) => { quick.push(now()); return Promise.resolve([]); }, onResults: () => {} });
  const t0 = now();
  box3.type('x'); await advance(1000);
  eq(t, quick.map((x) => x - t0), [300], 'wait defaults to 300 ms');
}
