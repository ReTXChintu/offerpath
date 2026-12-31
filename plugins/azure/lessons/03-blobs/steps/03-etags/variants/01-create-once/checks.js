export default async function check(ctx, t) {
  const mod = await ctx.load(['claimJob']);
  if (!mod) return;
  const s = await ctx.storage();
  const c = await s.container('jobs');
  for (let night = 1; night <= 3; night++) {
    const blob = () => c.getBlockBlobClient(`report-${night}.json`);
    const owners = ['web-1', 'web-2', 'web-3', 'web-4'];
    const r = await ctx.attempt(() => Promise.all(owners.map((o) => mod.claimJob(blob(), o))));
    const label = `Night ${night}: exactly one of four instances wins`;
    if (!ctx.finished(t, r, label)) return;
    const winners = owners.filter((_, i) => r.value[i] === true);
    if (!t.ok(winners.length === 1, label, `${winners.length} instances got true. Between "is it there?" and "write it" another instance can write.`)) return;
    t.equal(await s.json('jobs', `report-${night}.json`), { owner: winners[0] }, `Night ${night}: the blob names the winner`);
  }
  t.equal(await mod.claimJob(c.getBlockBlobClient('report-1.json'), 'late'), false, 'A late instance gets false');
  const other = await ctx.attempt(() => mod.claimJob(s.blobs.getContainerClient('nowhere').getBlockBlobClient('x'), 'web-1'));
  t.equal(other.error?.statusCode, 404, 'Any other error passes through (here: the container is missing)');
}
