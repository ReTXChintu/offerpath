export default async function check(ctx, t) {
  expectNoTypeErrors(t, ctx);
  t.ok(!uses(ctx.source, /\bany\b|\bas\s+\w/), 'No `any` and no `as` casts', 'Narrow with checks instead of casting with as or switching the checker off with any.');
  const mod = loadTs(ctx, t, ['errorMessage']);
  if (!mod) return;
  class HttpError extends Error {}
  const cases = [
    [new Error('Disk full'), 'Disk full', 'an Error'],
    [new HttpError('Not found'), 'Not found', 'a subclass of Error'],
    ['Timed out', 'Timed out', 'a string'],
    [{ message: 'Bad input' }, 'Bad input', 'an object with a message'],
    [{ message: 42 }, 'Something went wrong', 'an object whose message is not a string'],
    [null, 'Something went wrong', 'null'],
    [undefined, 'Something went wrong', 'undefined'],
  ];
  for (const [input, want, what] of cases) {
    const r = attempt(() => mod.errorMessage(input));
    if (r.error) t.fail(`For ${what}: ${show(want)}`, `It threw: ${r.error.message}`);
    else eq(t, r.value, want, `For ${what}: ${show(want)}`);
  }
}
