export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['makeHandlers']);
  if (!mod) return;
  const hs = mod.makeHandlers(['Save', 'Undo', 'Redo']);
  eq(t, hs.length, 3, 'One handler per label');
  const got = hs.map((h) => h());
  eq(t, got, ['0: Save', '1: Undo', '2: Redo'], 'Each handler knows its own index and label', got[0] === '3: undefined' ? 'Every handler says "3: undefined": they all share one i, which is 3 after the loop.' : undefined);
}
