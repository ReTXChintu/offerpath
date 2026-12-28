const NAMES = {
  a: 'create a short link',
  b: 'redirect',
  c: 'under 50 ms',
  d: 'expiry date',
  e: '99.9% uptime',
  f: 'no link lost',
  g: 'click counts',
  h: '10x traffic',
};

export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['requirements']);
  if (!mod) return;
  const r = mod.requirements || {};
  const all = [...(r.functional || []), ...(r.nonFunctional || [])].map((x) => String(x).toLowerCase());
  const missing = Object.keys(NAMES).filter((k) => !all.includes(k));
  t.ok(!missing.length, 'Every statement is sorted', `Not sorted yet: ${missing.map((k) => `${k} (${NAMES[k]})`).join(', ')}.`);
  const twice = Object.keys(NAMES).filter((k) => all.filter((x) => x === k).length > 1);
  t.ok(!twice.length, 'No statement is in both lists', `In both lists: ${twice.join(', ')}. A statement is either a feature or a quality.`);
  sameSet(t, r.functional, ['a', 'b', 'd', 'g'], 'Functional: the features a user can use', NAMES);
  sameSet(t, r.nonFunctional, ['c', 'e', 'f', 'h'], 'Non-functional: speed, uptime, durability, scale', NAMES);
}
