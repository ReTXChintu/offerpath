const THIRTY_MINUTES = 30 * 60;

export async function startSession(redis, id, user) {
  const session = { userId: user.userId, name: user.name, cartItems: 0 };
  await redis.set(`session:${id}`, JSON.stringify(session), 'EX', THIRTY_MINUTES);
}

export async function addToCart(redis, id, quantity) {
  const session = JSON.parse(await redis.get(`session:${id}`));
  session.cartItems += quantity;
  await redis.set(`session:${id}`, JSON.stringify(session), 'EX', THIRTY_MINUTES);
  return session.cartItems;
}

export async function readSession(redis, id) {
  return JSON.parse(await redis.get(`session:${id}`));
}
