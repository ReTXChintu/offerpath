export default async function check(ctx, t) {
  expectNoTypeErrors(t, ctx);
  const mod = loadTs(ctx, t, ['area']);
  if (!mod) return;
  eq(t, Math.round(mod.area({ kind: 'circle', radius: 2 }) * 100) / 100, 12.57, 'A circle with radius 2 is about 12.57');
  eq(t, mod.area({ kind: 'square', size: 3 }), 9, 'A square with size 3 is 9');
  eq(t, mod.area({ kind: 'rect', width: 2, height: 5 }), 10, 'A 2 × 5 rect is 10');
  await typeTest(ctx, t, 'A rect needs its own fields', `
// @ts-expect-error
area({ kind: 'rect', size: 3 });
`);
}
