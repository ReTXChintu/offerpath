async function transfer(fromEmail, toEmail, amount) {
  // TODO: wrap this in dataSource.transaction(async (manager) => { ... })
  // and use manager instead of the repository.
  const repo = dataSource.getRepository(User);
  await repo.decrement({ email: fromEmail }, 'balance', amount);
  await repo.increment({ email: toEmail }, 'balance', amount);
  const from = await repo.findOneBy({ email: fromEmail });
  if (from.balance < 0) throw new Error('Not enough money');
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
