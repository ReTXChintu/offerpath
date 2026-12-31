export default async function check(ctx, t) {
  const mod = await ctx.load(['fuseWeighted']);
  if (!mod) return;
  const rows = (ids) => [...ids].map((id) => ({ id }));
  const ids = (list) => list?.map?.((r) => r.id).join('') ?? list;
  const round = (x) => Math.round(x * 1e6) / 1e6;
  const rankings = [{ rows: rows('abc'), weight: 1 }, { rows: rows('bda'), weight: 1 }, { rows: rows('eb'), weight: 0.5 }];
  const all = mod.fuseWeighted(rankings, { k: 10, minLists: 1 });
  t.equal(ids(all), 'badce', 'b is in all three lists and wins; e is first, but only in the weak list', `It gave ${ctx.show(ids(all))}.`);
  t.equal(all.map((r) => round(r.sum)), [2 / 62 + 0, 0, 0, 0, 0].map((_, i) => round([1 / 62 + 1 / 61 + 0.5 / 62, 1 / 61 + 1 / 63, 1 / 62, 1 / 63, 0.5 / 61][i])), 'The sums are weight / (60 + place), added up');
  t.equal(ids(mod.fuseWeighted(rankings, { k: 10, minLists: 2 })), 'ba', 'At least two lists: only b and a are left');
  t.equal(ids(mod.fuseWeighted(rankings, { k: 1, minLists: 1 })), 'b', 'k = 1: only the best');
  t.equal(ids(mod.fuseWeighted([{ rows: rows('xy'), weight: 1 }, { rows: rows('yx'), weight: 1 }], { k: 2, minLists: 1 })), 'xy', 'Equal sums: the first list decides');
  t.equal(mod.fuseWeighted([], { k: 5, minLists: 1 }), [], 'No lists: an empty result');
}
