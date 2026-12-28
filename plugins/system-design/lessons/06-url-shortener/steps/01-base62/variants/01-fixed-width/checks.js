export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['encode7', 'decode']);
  if (!mod) return;
  const r = attempt(() => [0, 61, 62, 3_521_614_606_207].map(mod.encode7));
  if (r.error) return t.fail('encode7 runs', `It threw: ${describeError(r.error)}`);
  eq(t, r.value, ['0000000', '000000Z', '0000010', 'ZZZZZZZ'], 'Codes are padded with 0 to 7 characters', r.value[0] === '' ? 'Zero gave an empty code. Pad on the left to 7 characters.' : undefined);
  eq(t, mod.decode('0000010'), 62, 'decode accepts padded codes');
  const nums = [7, 99_999, 56_800_235_583];
  eq(t, nums.map((n) => mod.decode(mod.encode7(n))), nums, 'decode(encode7(n)) gives n back');
  const big = attempt(() => mod.encode7(3_521_614_606_208));
  t.ok(big.error instanceof Error, '62⁷ needs 8 characters: encode7 throws', big.error ? '' : `It returned ${show(big.value)}. Throw an Error when the code is longer than 7.`);
}
