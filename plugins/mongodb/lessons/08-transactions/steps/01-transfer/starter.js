export async function transfer(client, db, fromId, toId, amount) {
  const wallets = db.collection('wallets');
  const from = await wallets.findOne({ _id: fromId });
  if (!from || from.balance < amount) throw new Error('Not enough money');
  await wallets.updateOne({ _id: fromId }, { $inc: { balance: -amount } });
  const credited = await wallets.updateOne({ _id: toId }, { $inc: { balance: amount } });
  if (credited.matchedCount === 0) throw new Error('No such wallet');
  await db.collection('transfers').insertOne({ fromId, toId, amount, at: new Date() });
}
