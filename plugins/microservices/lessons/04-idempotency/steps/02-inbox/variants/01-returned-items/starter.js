export async function onItemReturned({ db }, event) {
  const { left } = await db.get('stock', event.sku);
  await db.update('stock', event.sku, { left: left + event.quantity });
  await db.insert('processed_messages', { id: event.messageId });
}
