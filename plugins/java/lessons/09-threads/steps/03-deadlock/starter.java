// Given: class Account { long id(); int balance(); void withdraw(int amount); void deposit(int amount); }

class Transfers {
    static void transfer(Account from, Account to, int amount) {
        synchronized (from) {
            from.withdraw(amount);
            synchronized (to) {
                to.deposit(amount);
            }
        }
    }
}
