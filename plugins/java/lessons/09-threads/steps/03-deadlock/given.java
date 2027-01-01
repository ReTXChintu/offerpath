class Account {
    private final long id;
    private int balance;

    Account(long id, int balance) {
        this.id = id;
        this.balance = balance;
    }

    long id() {
        return id;
    }

    int balance() {
        return balance;
    }

    /** Takes a moment. Throws IllegalStateException when there isn't enough money. */
    void withdraw(int amount) {
        if (balance < amount) throw new IllegalStateException("Not enough money in account " + id);
        balance -= amount;
        try {
            Thread.sleep(5);
        } catch (InterruptedException e) {
            throw new IllegalStateException("interrupted", e);
        }
    }

    void deposit(int amount) {
        balance += amount;
    }
}
