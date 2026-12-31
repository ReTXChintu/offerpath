export async function onItemReturned({ db }, { messageId, sku, quantity }) {
  try {
    await db.transaction(async (tx) => {
      await tx.insert('processed_messages', { id: messageId });
      await tx.update('stock', sku, (row) => ({ left: row.left + quantity }));
    });
  } catch (error) {
    if (error.code !== 'DUPLICATE') throw error;
  }
}
