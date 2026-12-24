export async function transfer(client, db, fromId, toId, amount) {
  const wallets = db.collection('wallets');
  const session = client.startSession();
  try {
    await session.withTransaction(async () => {
      const debited = await wallets.updateOne(
        { _id: fromId, balance: { $gte: amount } },
        { $inc: { balance: -amount } },
        { session },
      );
      if (debited.matchedCount === 0) throw new Error('Not enough money');
      const credited = await wallets.updateOne(
        { _id: toId },
        { $inc: { balance: amount } },
        { session },
      );
      if (credited.matchedCount === 0) throw new Error('No such wallet');
      await db
        .collection('transfers')
        .insertOne({ fromId, toId, amount, at: new Date() }, { session });
    });
  } finally {
    await session.endSession();
  }
}
