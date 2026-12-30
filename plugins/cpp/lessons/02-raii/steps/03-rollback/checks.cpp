#include "main.cpp"
#include "lab.h"

CHECK("A purchase that succeeds keeps the change") {
  Account a{1000};
  EXPECT(purchase(a, 300, true), "purchase(a, 300, true) with a balance of 1000 must return true.");
  EXPECT_EQ(a.balance, 700L, "the balance after a successful purchase of 300 from 1000");
}

CHECK("A purchase that returns early is rolled back") {
  Account a{1000};
  EXPECT(!purchase(a, 300, false), "purchase must return false when the shipping can't be booked.");
  EXPECT_EQ(a.balance, 1000L, "the balance after a purchase that returned early: the Transaction's destructor must put it back");
}

CHECK("A purchase that throws is rolled back") {
  Account a{100};
  EXPECT_THROWS(purchase(a, 300, true), std::runtime_error);
  EXPECT_EQ(a.balance, 100L, "the balance after a purchase that threw");
}

CHECK("The guard itself: rollback without commit, no rollback with commit") {
  Account a{50};
  {
    Transaction tx(a);
    a.balance = 999;
  }
  EXPECT_EQ(a.balance, 50L, "the balance after a Transaction ended without commit()");
  {
    Transaction tx(a);
    a.balance = 75;
    tx.commit();
  }
  EXPECT_EQ(a.balance, 75L, "the balance after a Transaction ended with commit()");
}

CHECK("A Transaction can't be copied") {
  EXPECT(!std::is_copy_constructible_v<Transaction> && !std::is_copy_assignable_v<Transaction>,
         "Transaction must not be copyable: two guards would both restore the balance. Delete its copy constructor and copy assignment.");
}
