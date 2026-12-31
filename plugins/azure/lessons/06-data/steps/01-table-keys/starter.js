export async function saveReading(table, { deviceId, at, value }) {
  await table.createEntity({
    partitionKey: 'readings',
    rowKey: `${deviceId}-${at.getTime()}`,
    deviceId,
    at,
    value,
  });
}

export async function readingsBetween(table, deviceId, from, to) {
  const list = [];
  for await (const row of table.listEntities()) {
    if (row.deviceId === deviceId && row.at >= from && row.at < to) list.push({ at: row.at, value: row.value });
  }
  return list;
}
