export function reconcile({ desired, pods }) {
  const alive = pods.filter((p) => p.status !== 'Terminating' && p.status !== 'Failed');
  const missing = desired - alive.length;
  if (missing >= 0) return { create: missing, remove: [] };

  const newestFirst = [...alive].sort((a, b) => b.createdAt - a.createdAt);
  return { create: 0, remove: newestFirst.slice(0, -missing).map((p) => p.name) };
}
