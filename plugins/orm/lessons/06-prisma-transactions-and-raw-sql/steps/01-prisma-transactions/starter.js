async function transfer(fromId, toId, amount) {
  // TODO: wrap in prisma.$transaction(async (tx) => { ... }) and use tx
  // TODO: after the decrement, throw new Error('Not enough money') if balance < 0
  await prisma.user.update({ where: { id: fromId }, data: { balance: { decrement: amount } } });
  await prisma.user.update({ where: { id: toId }, data: { balance: { increment: amount } } });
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
