export async function onPaymentSucceeded({ db }, event) {
  const seen = await db.get('processed_messages', event.id);
  if (seen) return;
  await db.insert('processed_messages', { id: event.id });
  const row = await db.get('points', event.customerId);
  await db.upsert('points', { id: event.customerId, balance: (row?.balance ?? 0) + event.points });
}
