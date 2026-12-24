export async function bigTickets(db) {
  return db
    .collection('orders')
    .countDocuments({ items: { $elemMatch: { price: { $gte: 1000 }, qty: { $gte: 2 } } } });
}
