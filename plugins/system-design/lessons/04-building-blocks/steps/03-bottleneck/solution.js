const reads = 9000;
const writes = 300;

export const answer = {
  utilisation: {
    loadBalancer: (reads + writes) / 50000, // 0.19
    appServers: (reads + writes) / (4 * 3000), // 0.78
    cache: reads / 100000, // 0.09
    database: (reads * 0.5 + writes) / 5000, // 0.96
  },
  failsFirst: 'database',
  fix: 'raise-cache-hit-rate',
  why: 'Most database load is reads that miss the cache, so a better hit rate (or replicas) removes it; writes are small.',
};
