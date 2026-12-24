import mongoose from 'mongoose';

const { Schema } = mongoose;

export function models(conn) {
  const Customer =
    conn.models.Customer ??
    conn.model('Customer', new Schema({ name: String, email: String, city: String }, { collection: 'users' }));
  const Order =
    conn.models.Order ??
    conn.model(
      'Order',
      new Schema(
        {
          userId: { type: Schema.Types.ObjectId, ref: 'Customer' },
          status: String,
          total: Number,
          createdAt: Date,
        },
        { collection: 'orders' },
      ),
    );
  return { Customer, Order };
}

export async function recentOrders(conn, n) {
  const { Order } = models(conn);
  return Order.find({}, 'total status createdAt userId')
    .sort({ createdAt: -1 })
    .limit(n)
    .populate('userId', 'name email')
    .lean();
}
