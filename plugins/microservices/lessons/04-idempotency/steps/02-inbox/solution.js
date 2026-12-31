export async function onPaymentSucceeded({ db }, event) {
  try {
    await db.transaction(async (tx) => {
      await tx.insert('processed_messages', { id: event.id });
      const row = await tx.get('points', event.customerId);
      await tx.upsert('points', { id: event.customerId, balance: (row?.balance ?? 0) + event.points });
    });
  } catch (error) {
    // Seen before: done already, so this is a success.
    if (error.code !== 'DUPLICATE') throw error;
  }
}
