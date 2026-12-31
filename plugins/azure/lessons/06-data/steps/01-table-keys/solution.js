import { odata } from '@azure/data-tables';

export async function saveReading(table, { deviceId, at, value }) {
  await table.upsertEntity({ partitionKey: deviceId, rowKey: at.toISOString(), value });
}

export async function readingsBetween(table, deviceId, from, to) {
  const filter = odata`PartitionKey eq ${deviceId} and RowKey ge ${from.toISOString()} and RowKey lt ${to.toISOString()}`;
  const list = [];
  for await (const row of table.listEntities({ queryOptions: { filter } })) {
    list.push({ at: new Date(row.rowKey), value: row.value });
  }
  return list;
}
