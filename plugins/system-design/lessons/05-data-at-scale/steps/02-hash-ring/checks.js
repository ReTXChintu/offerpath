export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['createRing', 'hash']);
  if (!mod) return;
  const h = mod.hash;
  const nodes = ['cache-a', 'cache-b', 'cache-c', 'cache-d'];
  const made = attempt(() => mod.createRing(nodes, 100));
  if (made.error) return t.fail('createRing runs', `It threw: ${describeError(made.error)}`);
  const ring = made.value;
  const keys = Array.from({ length: 4000 }, (_, i) => `user-${i}`);
  const before = keys.map((k) => ring.nodeFor(k));
  t.ok(before.every((n) => nodes.includes(n)), 'Every key maps to one of the nodes', `Some keys mapped to ${show(before.find((n) => !nodes.includes(n)))}.`);
  t.ok(keys.every((k, i) => ring.nodeFor(k) === before[i]), 'The same key always goes to the same node');

  // Points: the first point at or after the key's hash, wrapping round.
  const solo = mod.createRing(['only'], 3);
  t.ok(solo.nodeFor('x') === 'only', 'A ring with one node sends every key to it');
  const two = mod.createRing(['p', 'q'], 1);
  const hp = h('p#0');
  const hq = h('q#0');
  const owner = (k) => {
    const x = h(k);
    const lo = Math.min(hp, hq);
    const hi = Math.max(hp, hq);
    const loNode = hp < hq ? 'p' : 'q';
    const hiNode = hp < hq ? 'q' : 'p';
    return x <= lo || x > hi ? loNode : hiNode;
  };
  const sample = Array.from({ length: 200 }, (_, i) => `k${i}`);
  const wrong = sample.find((k) => two.nodeFor(k) !== owner(k));
  t.ok(!wrong, 'A key goes to the first point clockwise (at or after its hash), wrapping round', wrong ? `Key "${wrong}" (hash ${h(wrong)}) went to ${two.nodeFor(wrong)}. The points are p#0 at ${hp} and q#0 at ${hq}. Did you use hash(node + '#' + i) for the points?` : '');

  // Balance with virtual nodes.
  const count = {};
  for (const n of before) count[n] = (count[n] || 0) + 1;
  const shares = nodes.map((n) => (count[n] || 0) / keys.length);
  t.ok(shares.every((s) => s > 0.15 && s < 0.35), 'With 100 virtual nodes each server gets 15–35% of the keys', `Shares: ${shares.map((s) => `${Math.round(s * 100)}%`).join(', ')}. Place each node at vnodes points.`);

  // Add a fifth node: only about a fifth of the keys move, and only to it.
  ring.add('cache-e');
  const after = keys.map((k) => ring.nodeFor(k));
  const moved = keys.filter((_, i) => after[i] !== before[i]).length;
  const share = moved / keys.length;
  t.ok(share < 0.3 && share > 0.1, 'Adding a fifth server moves only about 1/5 of the keys', `${Math.round(share * 100)}% of the keys moved. With hash % N almost every key moves (about 80%); a ring should move about 20%.`);
  t.ok(keys.every((_, i) => after[i] === before[i] || after[i] === 'cache-e'), 'Every key that moved went to the new server', 'Some keys moved between the old servers. Only the new server should take keys.');

  // Remove a node: only its keys move.
  ring.remove('cache-b');
  const gone = keys.map((k) => ring.nodeFor(k));
  t.ok(gone.every((n, i) => n !== 'cache-b' && (after[i] === 'cache-b' || n === after[i])), 'Removing a server moves only its own keys');
}
