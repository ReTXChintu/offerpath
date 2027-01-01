export default async function check(ctx, t) {
  const mod = await ctx.load(['buildIndex', 'searchIndex', 'recall']);
  if (!mod) return;
  // 2000 points in 6 dimensions around 20 centres, the same ones every time.
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const unit = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
  const point = () => unit(Array.from({ length: 6 }, () => random() - 0.5));
  const centres = Array.from({ length: 20 }, point);
  const rows = Array.from({ length: 2000 }, (_, i) => ({ id: `r${i}`, vector: unit(centres[i % 20].map((x) => x + (random() - 0.5) * 0.9)) }));
  let compared = 0;
  const similarity = (a, b) => { compared += 1; return a.reduce((s, x, i) => s + x * b[i], 0); };

  t.equal([mod.recall([{ id: 'a' }, { id: 'b' }, { id: 'z' }, { id: 'y' }], [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]), mod.recall([], [{ id: 'a' }]), mod.recall([], [])], [0.5, 0, 1], 'recall: two of the four right ones were found, so 0.5');

  const index = mod.buildIndex(rows, centres, similarity);
  const queries = Array.from({ length: 30 }, point);
  const exact = (q) => rows.map((r) => ({ id: r.id, score: r.vector.reduce((s, x, i) => s + x * q[i], 0) })).sort((a, b) => b.score - a.score).slice(0, 10);
  const measure = (probes) => {
    compared = 0;
    const found = queries.map((q) => mod.searchIndex(index, q, { k: 10, probes, similarity }));
    const mean = queries.reduce((s, q, i) => { const f = new Set(found[i].map((x) => x.id)); return s + exact(q).filter((e) => f.has(e.id)).length / 10; }, 0) / queries.length;
    return { found, recall: mean, compared: Math.round(compared / queries.length) };
  };
  const all = measure(20), one = measure(1), five = measure(5);
  const line = (m) => `recall ${m.recall.toFixed(2)}, ${m.compared} comparisons per search`;
  t.equal(all.found[0].map((r) => r.id), exact(queries[0]).map((r) => r.id), 'All 20 lists searched: the same 10 rows as an exact search, best first');
  t.ok(all.recall === 1, 'With all lists the recall is 1');
  t.ok(one.compared <= 400, 'With 1 of 20 lists it compares only a small part of the 2000 rows', `It made ${one.compared} comparisons per search. Look only into the lists of the nearest centres.`);
  t.ok(one.recall < 1 && one.recall > 0.2, 'It is faster and misses some rows', `The recall is ${one.recall.toFixed(2)}.`);
  t.ok(five.recall > one.recall && five.compared > one.compared && five.recall > 0.8 && five.compared < 1200, 'With 5 lists: more work and a better recall', `1 list: ${line(one)}. 5 lists: ${line(five)}.`);
  t.ok(one.found.every((f) => f.every((x, i) => i === 0 || f[i - 1].score >= x.score) && f.length <= 10), 'Every result is sorted, with at most k rows');
  t.info('The trade', `1 list: ${line(one)} · 5 lists: ${line(five)} · 20 lists: ${line(all)}`);
}
