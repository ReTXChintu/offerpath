// Given: class Account { long id(); int balance(); void withdraw(int amount); void deposit(int amount); }

class Transfers {
    static void transfer(Account from, Account to, int amount) {
        Account first = from.id() < to.id() ? from : to;
        Account second = first == from ? to : from;
        synchronized (first) {
            synchronized (second) {
                from.withdraw(amount);
                to.deposit(amount);
            }
        }
    }
}
