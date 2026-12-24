class BankAccount {
  #balance = 0;

  constructor(owner) {
    this.owner = owner;
  }

  get balance() {
    return this.#balance;
  }

  deposit(amount) {
    BankAccount.#check(amount);
    this.#balance += amount;
    return this.#balance;
  }

  withdraw(amount) {
    BankAccount.#check(amount);
    if (amount > this.#balance) throw new RangeError('Not enough money');
    this.#balance -= amount;
    return this.#balance;
  }

  static #check(amount) {
    if (typeof amount !== 'number' || !(amount > 0)) {
      throw new RangeError('The amount must be a positive number');
    }
  }

  static fromJSON({ owner, balance }) {
    const account = new BankAccount(owner);
    if (balance > 0) account.deposit(balance);
    return account;
  }
}

class SavingsAccount extends BankAccount {
  #withdrawals = 0;

  constructor(owner, rate) {
    super(owner);
    this.rate = rate;
  }

  addInterest() {
    return this.deposit(this.balance * this.rate);
  }

  withdraw(amount) {
    if (this.#withdrawals >= 3) throw new Error('Withdrawal limit reached');
    const balance = super.withdraw(amount);
    this.#withdrawals += 1;
    return balance;
  }
}
