export async function transfer(redis, from, to, amount) {
  // WATCH belongs to the connection, so this transfer needs one of its own.
  const connection = redis.duplicate();
  try {
    for (;;) {
      await connection.watch(`credits:${from}`);
      const balance = Number(await connection.get(`credits:${from}`));
      if (balance < amount) return false;

      const done = await connection
        .multi()
        .decrby(`credits:${from}`, amount)
        .incrby(`credits:${to}`, amount)
        .exec();
      if (done !== null) return true;
      // Somebody changed the balance meanwhile: read it again.
    }
  } finally {
    connection.disconnect();
  }
}
