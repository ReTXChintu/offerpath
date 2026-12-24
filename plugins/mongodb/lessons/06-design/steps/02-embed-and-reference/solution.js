export async function addAddress(db, userId, address) {
  await db
    .collection('users')
    .updateOne({ _id: userId }, { $push: { addresses: { $each: [address], $slice: -3 } } });
}

export async function userProfile(db, userId) {
  const [profile] = await db
    .collection('users')
    .aggregate([
      { $match: { _id: userId } },
      {
        $lookup: {
          from: 'orders',
          let: { uid: '$_id' },
          pipeline: [
            { $match: { $expr: { $eq: ['$userId', '$$uid'] } } },
            { $sort: { createdAt: -1 } },
            { $limit: 3 },
            { $project: { total: 1, createdAt: 1 } },
          ],
          as: 'lastOrders',
        },
      },
      { $project: { _id: 0, name: 1, addresses: 1, lastOrders: 1 } },
    ])
    .toArray();
  return profile ?? null;
}
