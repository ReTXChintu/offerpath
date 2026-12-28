export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['mergeTimeline']);
  if (!mod) return;
  const inbox = [{ id: 9, at: 90 }, { id: 6, at: 60 }, { id: 2, at: 20 }];
  const starA = [{ id: 8, at: 80 }, { id: 5, at: 50 }, { id: 1, at: 10 }];
  const starB = [{ id: 7, at: 70 }, { id: 6, at: 60 }, { id: 3, at: 30 }];
  const copy = structuredClone([inbox, starA, starB]);
  const r = attempt(() => mod.mergeTimeline(inbox, [starA, starB], 5));
  if (r.error) return t.fail('mergeTimeline runs', `It threw: ${describeError(r.error)}`);
  const ids = (list) => (Array.isArray(list) ? list.map((p) => p.id) : list);
  eq(t, ids(r.value), [9, 8, 7, 6, 5], 'The 5 newest posts from all lists, newest first', 'Merge the lists by time, newest first, then take the first 5.');
  t.ok(same([inbox, starA, starB], copy), 'The input lists are not changed');
  const all = mod.mergeTimeline(inbox, [starA, starB], 50);
  eq(t, ids(all), [9, 8, 7, 6, 5, 3, 2, 1], 'Post 6 appears once, though it is in two lists', 'A post can be in the inbox and a celebrity list. Keep each id once.');
  eq(t, ids(mod.mergeTimeline([], [], 10)), [], 'No posts gives an empty timeline');
  eq(t, ids(mod.mergeTimeline([{ id: 4, at: 5 }], [[{ id: 7, at: 5 }]], 2)), [7, 4], 'Same time: the higher id comes first');
}
