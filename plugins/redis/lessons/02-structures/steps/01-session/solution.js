const THIRTY_MINUTES = 30 * 60;

export async function startSession(redis, id, user) {
  const key = `session:${id}`;
  await redis
    .multi()
    .hset(key, { userId: user.userId, name: user.name, cartItems: 0 })
    .expire(key, THIRTY_MINUTES)
    .exec();
}

export async function addToCart(redis, id, quantity) {
  const key = `session:${id}`;
  const [[, cartItems]] = await redis
    .multi()
    .hincrby(key, 'cartItems', quantity)
    .expire(key, THIRTY_MINUTES)
    .exec();
  return cartItems;
}

export async function readSession(redis, id) {
  const session = await redis.hgetall(`session:${id}`);
  if (!session.userId) return null;
  return { userId: session.userId, name: session.name, cartItems: Number(session.cartItems) };
}
