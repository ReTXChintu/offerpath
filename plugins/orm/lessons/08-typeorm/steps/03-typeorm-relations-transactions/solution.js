async function transfer(fromEmail, toEmail, amount) {
  await dataSource.transaction(async (manager) => {
    await manager.decrement(User, { email: fromEmail }, 'balance', amount);
    await manager.increment(User, { email: toEmail }, 'balance', amount);
    const from = await manager.findOneBy(User, { email: fromEmail });
    if (from.balance < 0) throw new Error('Not enough money'); // -> ROLLBACK
  });
}

const out = {};
await transfer('asha@example.com', 'zoya@example.com', 100);
out.first = 'ok';
try {
  await transfer('kiran@example.com', 'zoya@example.com', 150);
  out.second = 'ok';
} catch (e) {
  out.second = 'rolled back';
}
return out;
