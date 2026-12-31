#include "main.cpp"
#include "lab.h"

#include <string>

CHECK("A transfer that works moves the money") {
  Account a(500, 10000), b(100, 10000);
  transfer(a, b, 200);
  EXPECT_EQ(a.balance(), 300L);
  EXPECT_EQ(b.balance(), 300L);
}

CHECK("A failed deposit undoes the withdrawal") {
  Account a(500, 10000), b(900, 1000);
  EXPECT_THROWS(transfer(a, b, 200), std::runtime_error, "transfer into an account that would pass its limit");
  EXPECT_EQ(a.balance(), 500L, "the balance of the paying account after the transfer failed: the withdrawal must be undone");
  EXPECT_EQ(b.balance(), 900L);
}

CHECK("The caller gets the original exception") {
  Account a(500, 10000), b(900, 1000);
  std::string message;
  try {
    transfer(a, b, 200);
  } catch (const std::runtime_error& e) {
    message = e.what();
  }
  EXPECT_EQ(message, std::string("over the account limit"), "the message of the exception that reaches the caller: rethrow with a bare throw");
}

CHECK("A failed withdrawal changes nothing") {
  Account a(50, 10000), b(100, 10000);
  EXPECT_THROWS(transfer(a, b, 200), std::runtime_error);
  EXPECT_EQ(a.balance(), 50L);
  EXPECT_EQ(b.balance(), 100L);
}

CHECK("add_all appends every item") {
  std::vector<int> target{1, 2};
  add_all(target, {3, 4, 5});
  EXPECT_EQ(target, std::vector<int>({1, 2, 3, 4, 5}));
  add_all(target, {});
  EXPECT_EQ(target.size(), std::size_t{5});
}

CHECK("add_all with a bad item leaves the target untouched") {
  std::vector<int> target{1, 2};
  EXPECT_THROWS(add_all(target, {3, 4, -1, 6}), std::invalid_argument);
  EXPECT_EQ(target, std::vector<int>({1, 2}), "target after add_all threw on the third of four items: all or nothing");
}
