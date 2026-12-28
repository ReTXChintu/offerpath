const OPTIONS = ['postgres', 'mongodb', 'redis', 'cassandra'];

export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['stores']);
  if (!mod) return;
  const s = mod.stores || {};
  const get = (k) => s[k] || {};

  pick(t, get('payments').pick, 'postgres', 'payments: a relational database', {
    mongodb: 'MongoDB can do transactions, but money between accounts and reports that join many tables are the classic relational case.',
    cassandra: 'Cassandra gives up multi-row transactions for write scale. Payments need all-or-nothing.',
  }, OPTIONS);
  why(t, get('payments').why, [['transaction', 'acid', 'atomic', 'all or nothing', 'all-or-nothing', 'join', 'constraint', 'consisten']], 'payments: the reason', ['transactions or joins']);

  pick(t, get('productCatalog').pick, 'mongodb', 'productCatalog: a document store', {
    postgres: 'Possible (with JSONB), but products with different fields per category, read as one record, are the classic document case.',
  }, OPTIONS);
  why(t, get('productCatalog').why, [['flexible', 'schema', 'document', 'different', 'nested', 'fields', 'shape', 'one read', 'together']], 'productCatalog: the reason', ['flexible schema or one document per product']);

  pick(t, get('sessions').pick, 'redis', 'sessions: an in-memory key-value store', {}, OPTIONS);
  why(t, get('sessions').why, [['memory', 'ttl', 'expire', 'fast', 'key']], 'sessions: the reason', ['in memory, by key, with a TTL']);

  pick(t, get('sensorReadings').pick, 'cassandra', 'sensorReadings: a wide-column store', {
    mongodb: 'MongoDB can shard, but 200,000 writes a second read by sensor and time range is the case wide-column stores are built for.',
  }, OPTIONS);
  why(t, get('sensorReadings').why, [['write', 'scale', 'partition', 'time', 'nodes', 'volume', 'throughput']], 'sensorReadings: the reason', ['huge writes, scaled out by partition']);
}
