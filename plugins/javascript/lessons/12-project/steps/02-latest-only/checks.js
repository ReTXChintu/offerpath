export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['createSearchBox']);
  if (!mod) return;
  const delays = { re: 900, react: 100 };
  const shown = [];
  const errors = [];
  const box = mod.createSearchBox({
    api: (q) => new Promise((r) => setTimeout(() => r([`${q} result`]), delays[q] ?? 50)),
    onResults: (r) => shown.push(r),
    onError: (m) => errors.push(m),
    wait: 300,
  });
  box.type('re'); await advance(400);
  box.type('react'); await advance(2000);
  eq(t, shown, [['react result']], 'A slow, older answer does not overwrite the newer one', shown.length > 1 ? `onResults got ${show(shown)}: the slow "re" answer arrived last and replaced "react". Only show answers for the latest search.` : undefined);
  box.type('re'); await advance(400);
  eq(t, shown.at(-1), ['re result'], 'The stale answer still filled the cache (no new wait)');

  let tries = 0;
  const times = [];
  const box2 = mod.createSearchBox({
    api: () => { tries += 1; times.push(now()); return tries < 3 ? Promise.reject(new Error('503')) : Promise.resolve(['ok']); },
    onResults: (r) => shown.push(r),
    onError: (m) => errors.push(m),
    wait: 100,
  });
  box2.type('flaky'); await advance(2000);
  eq(t, shown.at(-1), ['ok'], 'Two failures, then success: the results are shown', tries < 3 ? `The API was called ${tries} time(s). Retry after a failure.` : undefined);
  eq(t, times.map((x) => x - times[0]), [0, 100, 300], 'Retries wait 100 ms, then 200 ms');
  eq(t, errors, [], 'No error after a successful retry');

  const box3 = mod.createSearchBox({
    api: () => Promise.reject(new Error('down')),
    onResults: () => {},
    onError: (m) => errors.push(m),
    wait: 100,
  });
  const r = await attemptAsync(async () => { box3.type('x'); await advance(2000); });
  t.ok(!r.error, 'A failing search does not throw');
  eq(t, errors, ['Search failed, try again'], 'Three failures call onError once with the message');

  const lateErrors = [];
  let n = 0;
  const box4 = mod.createSearchBox({
    api: (q) => { n += 1; return q === 'old' ? Promise.reject(new Error('down')) : new Promise((res) => setTimeout(() => res(['new']), 10)); },
    onResults: () => {},
    onError: (m) => lateErrors.push(m),
    wait: 100,
  });
  box4.type('old'); await advance(150);
  box4.type('new'); await advance(2000);
  eq(t, lateErrors, [], 'An error for an older search is not shown');
}
