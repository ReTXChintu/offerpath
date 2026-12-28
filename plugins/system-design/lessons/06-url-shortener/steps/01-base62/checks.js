export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['encode', 'decode']);
  if (!mod) return;
  const r = attempt(() => [0, 9, 10, 35, 36, 61, 62, 3843, 3844].map(mod.encode));
  if (r.error) return t.fail('encode runs', `It threw: ${describeError(r.error)}`);
  eq(t, r.value.slice(0, 6), ['0', '9', 'a', 'z', 'A', 'Z'], 'Single digits: 0-9, then a-z, then A-Z', r.value[4] === '10' ? '36 became "10": that is base 36. Use all 62 characters of the alphabet.' : undefined);
  eq(t, r.value.slice(6), ['10', 'ZZ', '100'], '62 is "10", 3,843 is "ZZ", 3,844 is "100"');
  eq(t, mod.encode(3_521_614_606_207), 'ZZZZZZZ', '62⁷ − 1 is seven Zs (the largest 7-character code)');
  eq(t, mod.decode('ZZZZZZZ'), 3_521_614_606_207, 'decode("ZZZZZZZ") gives 62⁷ − 1');
  eq(t, mod.decode('10'), 62, 'decode("10") is 62');
  const nums = [1, 125, 999_999, 56_800_235_583, 1_234_567_890_123];
  const back = nums.map((n) => mod.decode(mod.encode(n)));
  eq(t, back, nums, 'decode(encode(n)) gives n back, also in the trillions');
  t.ok(nums.every((n) => /^[0-9a-zA-Z]+$/.test(mod.encode(n))), 'Codes use only the alphabet');
}
