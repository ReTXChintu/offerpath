function settle(expenses) {
  const balance = new Map();
  const add = (who, amount) => balance.set(who, (balance.get(who) ?? 0) + amount);
  for (const { by, amount, among } of expenses) {
    add(by, amount);
    for (const who of among) add(who, -amount / among.length);
  }
  const up = [...balance].filter(([, b]) => b > 0);
  const down = [...balance].filter(([, b]) => b < 0);
  const payments = [];
  while (up.length && down.length) {
    const amount = Math.min(up[0][1], -down[0][1]);
    payments.push({ from: down[0][0], to: up[0][0], amount });
    up[0][1] -= amount;
    down[0][1] += amount;
    if (up[0][1] === 0) up.shift();
    if (down[0][1] === 0) down.shift();
  }
  return payments;
}
