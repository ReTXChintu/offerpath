// The secret and the test values of RFC 6238, appendix B (the last six digits of the eight).
const SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const VECTORS = [[59, '287082'], [1111111109, '081804'], [1111111111, '050471'], [1234567890, '005924'], [2000000000, '279037'], [20000000000, '353130']];
const STEP = 30_000;

export default async function check(ctx, t) {
  const mod = await ctx.load(['codeAt', 'createSecondFactor']);
  if (!mod) return;
  const got = VECTORS.map(([seconds]) => mod.codeAt(SECRET, seconds * 1000));
  t.equal(got, VECTORS.map(([, code]) => code), 'The codes are those of RFC 6238, so every authenticator app agrees');
  t.ok(got.every((c) => typeof c === 'string' && c.length === 6), 'A code is always a text of six digits', `One is ${ctx.show(got.find((c) => typeof c !== 'string' || c.length !== 6))}.`);

  // Right in the middle of a step.
  ctx.clock.advance(STEP - (ctx.clock.now() % STEP) + STEP / 2);
  const at = (steps) => mod.codeAt(SECRET, ctx.clock.now() + steps * STEP);
  const fresh = (steps) => mod.createSecondFactor(SECRET)(at(steps));
  t.equal([fresh(0), fresh(-1), fresh(1)], [true, true, true], 'The code of now, the one before and the one after are accepted', 'Clocks differ by a few seconds.');
  t.equal([fresh(-2), fresh(2), fresh(-20)], [false, false, false], 'Older and later ones are not');

  const check = mod.createSecondFactor(SECRET);
  const code = at(0);
  t.equal([check(code), check(code)], [true, false], 'A code works once', 'Somebody who saw it being typed can use it again for the rest of its time.');
  t.equal(check(at(-1)), false, 'After it, the code of the step before is dead too');
  ctx.clock.advance(STEP);
  t.equal([check(code), check(at(0))], [false, true], 'In the next step the old code stays dead, and the new one works');
  const wrong = code === '000000' ? '111111' : '000000';
  const other = mod.createSecondFactor(SECRET);
  const answers = [wrong, '', undefined, null].map((c) => {
    try {
      return other(c);
    } catch (e) {
      return `it threw: ${e.message}`;
    }
  });
  t.equal(answers, [false, false, false, false], 'A wrong code or none is a no');
  t.equal(other(at(0)), true, 'A wrong try before doesn’t block the right code');
}
