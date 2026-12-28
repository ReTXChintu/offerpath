// Options: 'postgres', 'mongodb', 'redis', 'cassandra'
export const stores = {
  payments: { pick: 'postgres', why: 'ACID transactions make the transfer all or nothing, and joins serve the reports.' },
  productCatalog: { pick: 'mongodb', why: 'A flexible schema lets each product document have its own fields, read in one go.' },
  sessions: { pick: 'redis', why: 'Fast key lookups in memory, and a TTL expires the session by itself.' },
  sensorReadings: { pick: 'cassandra', why: 'It handles huge write volume and scales out, partitioned by sensor with rows sorted by time.' },
};
