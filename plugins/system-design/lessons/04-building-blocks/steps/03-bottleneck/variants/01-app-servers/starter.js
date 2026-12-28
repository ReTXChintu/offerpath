export const answer = {
  utilisation: {
    loadBalancer: 12600 / 50000,
    appServers: 12600 / (3 * 4000),
    cache: 12000 / 100000,
    database: (12000 + 600) / 5000,
  },
  failsFirst: 'database',
  fix: 'read-replicas',
  why: '',
};
