export async function relayOnce({ db, producer }) {
  const rows = await db.find('outbox', (row) => row.sentAt === null);
  for (const row of rows) {
    await db.update('outbox', row.id, { sentAt: Date.now() });
    await producer.send({
      topic: row.topic,
      messages: [{ key: row.key, value: JSON.stringify(row.value), headers: { 'event-id': row.id } }],
    });
  }
  return rows.length;
}
