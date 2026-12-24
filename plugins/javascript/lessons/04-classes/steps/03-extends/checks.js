export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['BankAccount', 'SavingsAccount']);
  if (!mod) return;
  const { BankAccount, SavingsAccount } = mod;
  const made = attempt(() => new SavingsAccount('Asha', 0.05));
  if (made.error) {
    t.fail('new SavingsAccount works', `It threw: ${made.error.name}: ${made.error.message}. In a subclass, call super before you touch this.`);
    return;
  }
  const s = made.value;
  t.ok(s instanceof SavingsAccount && s instanceof BankAccount, 'It is a SavingsAccount and a BankAccount');
  eq(t, [s.owner, s.rate, s.balance], ['Asha', 0.05, 0], 'owner, rate and balance are set');
  s.deposit(200);
  const interest = attempt(() => s.addInterest());
  eq(t, [interest.value, s.balance], [210, 210], 'addInterest() on 200 at 5% gives 210', interest.error ? `addInterest threw: ${interest.error.message}` : undefined);
  const w = [10, 10, 10].map((a) => attempt(() => s.withdraw(a)));
  eq(t, w.map((r) => r.value), [200, 190, 180], 'Three withdrawals work as before');
  const fourth = attempt(() => s.withdraw(10));
  t.ok(fourth.error instanceof Error && fourth.error.message === 'Withdrawal limit reached', 'The 4th withdrawal throws "Withdrawal limit reached"', fourth.error ? `It threw "${fourth.error.message}".` : 'The 4th withdrawal went through. Count the withdrawals and throw on the 4th.');
  eq(t, s.balance, 180, 'The refused withdrawal leaves the balance alone');
  const s2 = new SavingsAccount('Ravi', 0.1);
  s2.deposit(5);
  const tooMuch = attempt(() => s2.withdraw(50));
  t.ok(tooMuch.error instanceof RangeError, "The parent's rules still apply (not enough money)", 'Withdrawing more than the balance should still throw the parent RangeError. Reuse the parent method with super.');
}
