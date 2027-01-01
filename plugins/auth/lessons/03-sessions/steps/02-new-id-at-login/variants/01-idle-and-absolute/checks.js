const MINUTE = 60_000;

export default async function check(ctx, t) {
  const mod = await ctx.load(['createSessions']);
  if (!mod) return;
  const make = () => mod.createSessions({ idleMs: 30 * MINUTE, maxMs: 120 * MINUTE });
  const s = make();
  const id = s.start('u1');
  t.equal([s.find(id), s.find('made-up'), s.find(undefined)], ['u1', null, null], 'A session is found by its id only');
  t.ok(s.start('u1') !== id, 'Each start gives a new id');
  s.end(id);
  t.equal(s.find(id), null, 'An ended session is gone');

  const idle = make();
  const a = idle.start('u2');
  ctx.clock.advance(29 * MINUTE);
  t.equal(idle.find(a), 'u2', 'After 29 quiet minutes it still works');
  ctx.clock.advance(29 * MINUTE);
  t.equal(idle.find(a), 'u2', 'The use a moment ago started the idle time again');
  ctx.clock.advance(31 * MINUTE);
  t.equal(idle.find(a), null, 'After 31 quiet minutes it is over');
  t.equal(idle.size(), 0, 'It doesn’t stay in memory');

  const busy = make();
  const b = busy.start('u3');
  const seen = [];
  for (let i = 0; i < 13; i++) {
    ctx.clock.advance(10 * MINUTE);
    seen.push(busy.find(b));
  }
  t.equal(seen.slice(0, 11).every((u) => u === 'u3'), true, 'A busy session lives on for nearly two hours');
  t.equal(seen.at(-1), null, 'After two hours it ends, however busy it is', 'Each use made it live longer, so a stolen id would work for ever.');
}
