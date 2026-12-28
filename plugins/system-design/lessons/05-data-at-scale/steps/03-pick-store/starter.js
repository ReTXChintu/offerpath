// Options: 'postgres', 'mongodb', 'redis', 'cassandra'
export const stores = {
  payments: { pick: 'mongodb', why: '' },
  productCatalog: { pick: 'postgres', why: '' },
  sessions: { pick: 'postgres', why: '' },
  sensorReadings: { pick: 'mongodb', why: '' },
};
