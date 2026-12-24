export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['BankAccount']);
  if (!mod) return;
  const { BankAccount } = mod;
  const acc = new BankAccount('Asha');
  eq(t, [acc.owner, acc.balance], ['Asha', 0], 'A new account: owner set, balance 0');
  const steps = callOrFail(t, 'deposit and withdraw return the new balance', () => [acc.deposit(100), acc.withdraw(30)]);
  if (steps) eq(t, steps.value, [100, 70], 'deposit(100) then withdraw(30) return 100 and 70');
  t.ok(!Object.keys(acc).includes('balance') && !JSON.stringify(acc).includes('70'), 'The balance is private', 'The balance shows in Object.keys or JSON: it is a public property. Use a #private field and a getter.');
  attempt(() => { acc.balance = 1000000; });
  eq(t, acc.balance, 70, 'Nobody can set the balance from outside', 'Assigning to balance changed it. Give balance a getter only.');
  const errs = [() => acc.deposit(-5), () => acc.deposit(0), () => acc.deposit('10'), () => acc.withdraw(1000)].map((f) => attempt(f).error);
  t.ok(errs.every((e) => e instanceof RangeError), 'Bad amounts throw a RangeError', `These should throw a RangeError: deposit(-5), deposit(0), deposit("10"), withdraw(1000) with 70 in the account. Got: ${errs.map((e) => (e ? e.name : 'no error')).join(', ')}.`);
  eq(t, acc.balance, 70, 'A refused call leaves the balance alone');
  t.ok(typeof BankAccount.fromJSON === 'function', 'fromJSON is static', 'BankAccount.fromJSON is missing. Declare it with the static keyword.');
  const loaded = attempt(() => BankAccount.fromJSON({ owner: 'Ravi', balance: 50 })).value;
  t.ok(loaded instanceof BankAccount && loaded.owner === 'Ravi' && loaded.balance === 50, 'fromJSON makes an account with that balance', 'BankAccount.fromJSON({ owner: "Ravi", balance: 50 }) should return a BankAccount owned by Ravi with balance 50.');
}
