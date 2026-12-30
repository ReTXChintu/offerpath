#include <stdexcept>
#include <vector>

class Account {
 public:
  Account(long balance, long limit) : balance_(balance), limit_(limit) {}

  void withdraw(long amount) {
    if (amount > balance_) throw std::runtime_error("insufficient funds");
    balance_ -= amount;
  }

  void deposit(long amount) {
    if (balance_ + amount > limit_) throw std::runtime_error("over the account limit");
    balance_ += amount;
  }

  long balance() const { return balance_; }

 private:
  long balance_;
  long limit_;
};

// Moves amount from one account to the other, or changes nothing.
void transfer(Account& from, Account& to, long amount) {
  from.withdraw(amount);
  try {
    to.deposit(amount);
  } catch (...) {
    from.deposit(amount);
    throw;
  }
}

// Appends every item to target. A negative item is refused, and then target stays as it was.
void add_all(std::vector<int>& target, const std::vector<int>& items) {
  std::vector<int> updated = target;
  for (int item : items) {
    if (item < 0) throw std::invalid_argument("negative item");
    updated.push_back(item);
  }
  target.swap(updated);
}
