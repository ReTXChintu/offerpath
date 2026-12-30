#include "main.cpp"
#include "lab.h"

#include <sstream>

// The helpers are templates, so an operator that is missing is a failed check, not a compile error.
template <class M = Money>
long sum_of_temporaries(long a, long b) {
  if constexpr (requires { M{a} + M{b}; }) return (M{a} + M{b}).cents;
  else return -1;
}

template <class M = Money>
long add_assign(M& a, const M& b) {
  if constexpr (requires { a += b; }) return (a += b).cents;
  else return -1;
}

template <class M = Money>
int comparisons(const M& small, const M& big) {
  int ok = 0;
  if constexpr (requires { small == big; }) ok += (!(small == big) && small == small) ? 1 : 0;
  if constexpr (requires { small != big; }) ok += (small != big && !(small != small)) ? 1 : 0;
  if constexpr (requires { small < big; }) ok += (small < big && !(big < small) && !(small < small)) ? 1 : 0;
  if constexpr (requires { small <= big; }) ok += (small <= big && small <= small && !(big <= small)) ? 1 : 0;
  if constexpr (requires { small > big; }) ok += (big > small && !(small > big) && !(small > small)) ? 1 : 0;
  if constexpr (requires { small >= big; }) ok += (big >= small && small >= small && !(small >= big)) ? 1 : 0;
  return ok;
}

static std::string text_of(const Money& m) {
  std::ostringstream out;
  out << m;
  return out.str();
}

CHECK("a + b gives the sum and changes neither operand") {
  Money a{250}, b{100};
  Money c = a + b;
  EXPECT_EQ(c.cents, 350L);
  EXPECT_EQ(a.cents, 250L, "a.cents after a + b: plus must not change its left operand");
  EXPECT_EQ(b.cents, 100L);
}

CHECK("+ works on temporaries") {
  EXPECT_EQ(sum_of_temporaries(100, 50), 150L,
            "Money{100} + Money{50} (-1 means it does not compile: a temporary can't bind to a Money& parameter)");
}

CHECK("a += b adds to a and returns a") {
  Money a{250}, b{100};
  EXPECT_EQ(add_assign(a, b), 350L, "the result of a += b (-1 means there is no operator+=)");
  EXPECT_EQ(a.cents, 350L, "a.cents after a += b");
  EXPECT((COMPILES(Money&, (it += it) += it)), "a += b must return a reference to a (Money&), so it can be chained.");
}

CHECK("All six comparisons exist and agree") {
  EXPECT_EQ(comparisons(Money{100}, Money{250}), 6,
            "how many of ==, !=, <, <=, >, >= exist and give the right answer for $1.00 and $2.50 (and for a value with itself)");
}

CHECK("Printing: dollars, a dot and two digits of cents") {
  EXPECT_EQ(text_of(Money{1205}), std::string("$12.05"), "Money{1205} printed");
  EXPECT_EQ(text_of(Money{1250}), std::string("$12.50"));
  EXPECT_EQ(text_of(Money{7}), std::string("$0.07"), "Money{7} printed");
  EXPECT_EQ(text_of(Money{300}), std::string("$3.00"), "Money{300} printed");
  std::ostringstream out;
  out << Money{100} << " and " << Money{5};
  EXPECT_EQ(out.str(), std::string("$1.00 and $0.05"), "two amounts in one chain of <<");
}
