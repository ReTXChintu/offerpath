const PARTS = ['loadBalancer', 'appServers', 'cache', 'database'];
const FIXES = ['more-app-servers', 'raise-cache-hit-rate', 'read-replicas', 'shard-database', 'bigger-load-balancer'];

export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['answer']);
  if (!mod) return;
  const a = mod.answer || {};
  const u = a.utilisation || {};
  near(t, u.loadBalancer, 9300 / 50000, 'Load balancer: 9,300 of 50,000 (about 0.19)', { tolerance: 0.05 });
  near(t, u.appServers, 9300 / 12000, 'App servers: 9,300 shared by 4 × 3,000 (about 0.78)', {
    tolerance: 0.05,
    hints: [{ when: (g) => times(g, 9300 / 12000, 4), say: 'There are 4 servers: their capacity together is 12,000 a second.' }],
  });
  near(t, u.cache, 9000 / 100000, 'Cache: 9,000 reads of 100,000 (about 0.09)', { tolerance: 0.05 });
  near(t, u.database, 4800 / 5000, 'Database: half the reads plus all writes, 4,800 of 5,000 (about 0.96)', {
    tolerance: 0.05,
    hints: [
      { when: (g) => times(g, 300 / 5000, 1), say: 'The database also gets every read that misses the cache: half of 9,000.' },
      { when: (g) => times(g, 9300 / 5000, 1), say: 'Half the reads are answered by the cache and never reach the database.' },
    ],
  });
  pick(t, a.failsFirst, 'database', 'The database fails first', {
    appservers: 'App servers are at about 78%. Something else is closer to 100%.',
  }, PARTS);
  const fix = String(a.fix || '').trim().toLowerCase();
  const good = fix === 'raise-cache-hit-rate' || fix === 'read-replicas';
  const msg = {
    'shard-database': 'Only 300 of the 4,800 database requests are writes. Sharding splits writes; the load here is cache misses.',
    'more-app-servers': 'More app servers send even more traffic to the database, which is the part at 96%.',
    'bigger-load-balancer': 'The load balancer is at 19%. It is not the problem.',
  };
  t.ok(good, 'The fix takes reads off the database', !fix ? `Choose a fix: ${FIXES.join(', ')}.` : msg[fix] || `"${a.fix}" is not one of: ${FIXES.join(', ')}.`);
  why(t, a.why, [['read', 'miss', 'hit rate', 'cache']], 'The reason names where the load comes from', ['reads that miss the cache']);
}
