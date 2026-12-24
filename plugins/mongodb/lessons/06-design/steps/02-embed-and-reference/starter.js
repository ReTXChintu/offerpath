export async function addAddress(db, userId, address) {
  await db.collection('users').updateOne({ _id: userId }, { $push: { addresses: address } });
}

export async function userProfile(db, userId) {
  const user = await db.collection('users').findOne({ _id: userId });
  if (!user) return null;
  const lastOrders = await db
    .collection('orders')
    .find({ userId }, { projection: { total: 1, createdAt: 1 } })
    .toArray();
  return { name: user.name, addresses: user.addresses, lastOrders };
}
