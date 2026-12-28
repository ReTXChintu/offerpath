Another design, another problem:

- traffic: 12,000 reads and 600 writes per second;
- load balancer: handles 50,000 per second;
- app servers: 3, each handles 4,000 per second;
- cache: hit rate 90%, handles 100,000 per second;
- database: handles 5,000 per second in total (reads and writes).

Fill `answer`: `utilisation` (for `loadBalancer`, `appServers`, `cache`, `database`, as fractions), `failsFirst`, `fix` (one of `'more-app-servers'`, `'raise-cache-hit-rate'`, `'read-replicas'`, `'shard-database'`, `'bigger-load-balancer'`) and `why`.
