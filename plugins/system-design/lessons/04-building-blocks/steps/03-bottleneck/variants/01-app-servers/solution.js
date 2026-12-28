const reads = 12000;
const writes = 600;

export const answer = {
  utilisation: {
    loadBalancer: (reads + writes) / 50000, // 0.25
    appServers: (reads + writes) / (3 * 4000), // 1.05: over capacity
    cache: reads / 100000, // 0.12
    database: (reads * 0.1 + writes) / 5000, // 0.36
  },
  failsFirst: 'appServers',
  fix: 'more-app-servers',
  why: 'The app servers get every request and are over capacity; they are stateless, so adding servers behind the load balancer spreads the load.',
};
