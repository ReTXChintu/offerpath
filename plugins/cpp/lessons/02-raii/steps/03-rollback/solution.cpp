#include <stdexcept>

struct Account {
  long balance = 0;
};

// Puts the account's balance back when it is destroyed, unless commit() was called.
class Transaction {
 public:
  explicit Transaction(Account& account) : account_(account), before_(account.balance) {}
  ~Transaction() {
    if (!committed_) account_.balance = before_;
  }

  Transaction(const Transaction&) = delete;
  Transaction& operator=(const Transaction&) = delete;

  void commit() { committed_ = true; }

 private:
  Account& account_;
  long before_;
  bool committed_ = false;
};

// Takes price from the account. Nothing changes when the money is short
// (it throws) or the shipping can't be booked (it returns false).
bool purchase(Account& account, long price, bool shipping_ok) {
  Transaction tx(account);
  account.balance -= price;
  if (account.balance < 0) throw std::runtime_error("insufficient funds");
  if (!shipping_ok) return false;
  tx.commit();
  return true;
}
