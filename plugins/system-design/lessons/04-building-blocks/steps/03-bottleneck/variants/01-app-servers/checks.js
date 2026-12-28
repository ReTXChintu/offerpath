const PARTS = ['loadBalancer', 'appServers', 'cache', 'database'];

export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['answer']);
  if (!mod) return;
  const a = mod.answer || {};
  const u = a.utilisation || {};
  near(t, u.loadBalancer, 12600 / 50000, 'Load balancer: about 0.25', { tolerance: 0.05 });
  near(t, u.appServers, 12600 / 12000, 'App servers: 12,600 of 12,000 (about 1.05, over capacity)', { tolerance: 0.05 });
  near(t, u.cache, 0.12, 'Cache: about 0.12', { tolerance: 0.05 });
  near(t, u.database, 1800 / 5000, 'Database: 10% of the reads plus all writes, 1,800 of 5,000 (about 0.36)', {
    tolerance: 0.05,
    hints: [{ when: (g) => times(g, 12600 / 5000, 1), say: 'With a 90% hit rate, only one read in ten reaches the database.' }],
  });
  pick(t, a.failsFirst, 'appServers', 'The app servers fail first', { database: 'The cache answers 90% of the reads, so the database is at about 36%. Look for the part over 100%.' }, PARTS);
  pick(t, a.fix, 'more-app-servers', 'Add app servers', { 'read-replicas': 'The database is fine. The part over capacity gets every request.' });
  why(t, a.why, [['every request', 'all request', 'all traffic', 'over capacity', 'stateless', 'scale out', 'horizontal', 'more servers', 'add']], 'The reason says why more servers help', ['they get every request and scale out']);
}
