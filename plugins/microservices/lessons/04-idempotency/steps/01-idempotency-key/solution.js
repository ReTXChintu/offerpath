export async function charge({ db, provider }, { key, body }) {
  const request = JSON.stringify(body);
  try {
    await db.insert('idempotency', { id: key, request, reply: null });
  } catch (error) {
    if (error.code !== 'DUPLICATE') throw error;
    const first = await db.get('idempotency', key);
    if (first && first.request !== request) return { status: 422, body: { error: 'key reused' } };
    return first?.reply ?? { status: 409, body: { error: 'in progress' } };
  }

  let result;
  try {
    result = await provider.charge(body, key);
  } catch (error) {
    await db.delete('idempotency', key);
    throw error;
  }
  const reply = { status: 201, body: { chargeId: result.chargeId } };
  await db.update('idempotency', key, { reply });
  return reply;
}
