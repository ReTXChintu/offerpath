export async function bigTickets(db) {
  return db.collection('orders').countDocuments({ 'items.price': { $gte: 1000 }, 'items.qty': { $gte: 2 } });
}
