export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['planParts']);
  if (!mod) return;
  const MiB = 1024 * 1024;
  const GiB = 1024 * MiB;
  const r = attempt(() => mod.planParts(20 * MiB, 8 * MiB));
  if (r.error) return t.fail('planParts runs', `It threw: ${describeError(r.error)}`);
  const parts = r.value || [];
  eq(t, parts.map((p) => p.partNumber), [1, 2, 3], '20 MiB in 8 MiB parts: 3 parts, numbered from 1', parts[0] && parts[0].partNumber === 0 ? 'S3 part numbers start at 1.' : undefined);
  eq(t, parts.map((p) => [p.start, p.end]), [[0, 8 * MiB], [8 * MiB, 16 * MiB], [16 * MiB, 20 * MiB]], 'Parts cover the file exactly; the last one is smaller', parts.length && parts[parts.length - 1].end > 20 * MiB ? 'The last part ends past the end of the file. Stop it at size.' : undefined);

  const small = mod.planParts(3 * MiB, 1 * MiB);
  eq(t, small.map((p) => [p.start, p.end]), [[0, 3 * MiB]], 'A preferred size under 5 MiB is raised to 5 MiB', 'Parts before the last must be at least 5 MiB, so 1 MiB parts are not allowed.');

  const big = mod.planParts(100 * GiB);
  t.ok(big.length <= 10_000, '100 GiB stays within 10,000 parts', `${big.length} parts. Grow the part size so the count stays at 10,000 or fewer.`);
  const covered = big.length && big[0].start === 0 && big[big.length - 1].end === 100 * GiB && big.every((p, i) => i === 0 || p.start === big[i - 1].end);
  t.ok(covered, '100 GiB: parts follow each other with no gap and end at the size');
  const sizes = big.slice(0, -1).map((p) => p.end - p.start);
  t.ok(sizes.every((s) => s === sizes[0]), '100 GiB: every part but the last has the same size');

  eq(t, mod.planParts(0), [], 'An empty file has no parts');
  eq(t, mod.planParts(5 * MiB + 1, 5 * MiB).length, 2, 'One byte over a part makes a second, tiny last part');
}
