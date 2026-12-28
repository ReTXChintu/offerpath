export const answer = {
  utilisation: {
    loadBalancer: 9300 / 50000,
    appServers: 9300 / 3000,
    cache: 0,
    database: 300 / 5000,
  },
  failsFirst: 'appServers',
  fix: 'more-app-servers',
  why: '',
};
