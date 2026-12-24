async function transfer(fromId, toId, amount) {
  return prisma.$transaction(async (tx) => {
    const from = await tx.user.update({
      where: { id: fromId },
      data: { balance: { decrement: amount } },
    });
    if (from.balance < 0) throw new Error('Not enough money');
    await tx.user.update({ where: { id: toId }, data: { balance: { increment: amount } } });
  });
}

const results = [];
for (const [from, to, amount] of [[1, 2, 100], [4, 5, 500]]) {
  try {
    await transfer(from, to, amount);
    results.push('ok');
  } catch (e) {
    results.push('failed: ' + e.message);
  }
}
return results;
