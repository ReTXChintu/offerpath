const pod = (name, createdAt, status = 'Running') => ({ name, createdAt, status });

export default async function check(ctx, t) {
  const m = await ctx.load(['reconcile']);
  if (!m) return;
  /** The answer as { create, remove }, or null after a red line when it has another shape. */
  const ask = (desired, pods) => {
    const r = m.reconcile({ desired, pods });
    if (!r || typeof r.create !== 'number' || !Array.isArray(r.remove)) throw new Error(`reconcile should return { create: number, remove: [names] }, got ${ctx.display(r)}`);
    return { create: r.create, remove: [...r.remove].sort() };
  };
  const three = [pod('a', 1), pod('b', 2), pod('c', 3)];

  t.equal(ask(3, []), { create: 3, remove: [] }, 'An empty cluster gets 3 pods');
  t.equal(ask(3, three), { create: 0, remove: [] }, 'When desired and actual match, nothing happens');
  t.equal(ask(3, [pod('a', 1), pod('b', 2, 'Pending')]), { create: 1, remove: [] }, 'A Pending pod counts',
    'One pod runs and one is starting, so 1 is missing. Without counting Pending pods, every pass would create more.');
  t.equal(ask(3, [pod('a', 1), pod('b', 2, 'Failed'), pod('c', 3, 'Terminating')]), { create: 2, remove: [] }, 'Failed and Terminating pods don’t count',
    'Only a is alive, so 2 pods are missing.');
  t.equal(ask(1, [pod('b', 2), pod('c', 3), pod('a', 1)]), { create: 0, remove: ['b', 'c'] }, 'Scaling down removes the newest pods');
  t.equal(ask(0, three).remove, ['a', 'b', 'c'], 'Zero replicas removes them all');
  const list = [pod('b', 2), pod('c', 3), pod('a', 1)];
  ask(1, list);
  t.equal(list.map((p) => p.name), ['b', 'c', 'a'], 'The list it was given is unchanged', 'Your function reordered the pods it was given. Sort a copy.');

  // The loop itself: things break, and every pass closes the gap that is there.
  let pods = [];
  let n = 0;
  const pass = (desired) => {
    const { create, remove } = ask(desired, pods);
    pods = pods.filter((p) => !remove.includes(p.name) && p.status !== 'Failed').map((p) => ({ ...p, status: 'Running' }));
    for (let i = 0; i < Math.min(create, 50); i++) pods.push(pod(`pod-${++n}`, n, 'Pending'));
    return pods.length;
  };
  const sizes = [pass(3), pass(3), pass(5), pass(5), pass(2)];
  pods[0].status = 'Failed';
  sizes.push(pass(2), pass(2));
  t.equal(sizes, [3, 3, 5, 5, 2, 2, 2], 'Run as a loop it settles: 3, 5, 2, and heals a failed pod',
    `The number of pods after each pass was ${sizes.join(', ')}; wanted 3, 3, 5, 5, 2, 2, 2.`);
}
