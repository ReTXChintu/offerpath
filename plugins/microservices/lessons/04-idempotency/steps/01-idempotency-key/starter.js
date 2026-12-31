export async function charge({ db, provider }, { key, body }) {
  const seen = await db.get('idempotency', key);
  if (seen) return seen.reply;
  const { chargeId } = await provider.charge(body, key);
  const reply = { status: 201, body: { chargeId } };
  await db.insert('idempotency', { id: key, reply });
  return reply;
}
