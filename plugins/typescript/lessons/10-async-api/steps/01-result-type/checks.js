export default async function check(ctx, t) {
  expectNoTypeErrors(t, ctx);
  const mod = loadTs(ctx, t, ['tryAsync']);
  if (!mod) return;
  const good = await attemptAsync(() => mod.tryAsync(async () => 42));
  eq(t, good.error ? `rejected: ${good.error.message}` : good.value, { ok: true, value: 42 }, 'A resolved promise gives { ok: true, value }');
  const cases = [
    [async () => { throw new Error('Network down'); }, 'Network down', 'an Error'],
    [() => Promise.reject('Timed out'), 'Timed out', 'a string'],
    [() => Promise.reject(404), 'Unknown error', 'a number'],
  ];
  for (const [fn, message, what] of cases) {
    const r = await attemptAsync(() => mod.tryAsync(fn));
    if (r.error) t.fail(`A rejection with ${what} gives { ok: false }`, 'tryAsync rejected. Catch the error and return { ok: false, error } instead.');
    else eq(t, r.value, { ok: false, error: message }, `A rejection with ${what} gives { ok: false }`);
  }
  await typeTest(ctx, t, 'The caller must check ok first', `
declare const __r: Result<number>;
if (__r.ok) {
  const __v: number = __r.value;
} else {
  const __e: string = __r.error;
}
// @ts-expect-error
__r.value;
`, 'Result should be a union, so value only exists after checking ok.');
  await typeTest(ctx, t, 'tryAsync returns Promise<Result<T>>', `
const __p: Promise<Result<string>> = tryAsync(async () => 'hi');
// @ts-expect-error
const __q: Promise<Result<number>> = tryAsync(async () => 'hi');
`);
}
