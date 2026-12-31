#include "main.cpp"
#include "lab.h"

// What any other call does to the stack memory a returned function left behind.
static int use_the_stack() {
  volatile int noise[256];
  for (int i = 0; i < 256; i++) noise[i] = 0x5A5A5A5A;
  return noise[17];
}

CHECK("A counter counts up from its start") {
  auto next = make_counter(10);
  use_the_stack();
  EXPECT_EQ(next(), 11, "the first call of a counter made with make_counter(10). A wrong number means the lambda refers to a local of make_counter, which is gone");
  EXPECT_EQ(next(), 12);
  EXPECT_EQ(next(), 13);
}

CHECK("Two counters keep their own count") {
  auto a = make_counter(0);
  auto b = make_counter(100);
  use_the_stack();
  EXPECT_EQ(a(), 1, "the first call of counter a, made with make_counter(0) before a second counter was made. Each lambda needs its own copy of the count");
  EXPECT_EQ(b(), 101, "the first call of counter b, made with make_counter(100)");
  EXPECT_EQ(a(), 2, "the second call of counter a");
  EXPECT_EQ(b(), 102, "the second call of counter b");
}

CHECK("A copy of a counter continues on its own") {
  auto a = make_counter(5);
  use_the_stack();
  a();
  auto b = a;
  EXPECT_EQ(a(), 7, "the second call of a counter made with make_counter(5)");
  EXPECT_EQ(b(), 7, "a copy of the counter has its own copy of the count");
}

CHECK("Each multiplier keeps its own factor") {
  auto fns = make_multipliers(4);
  use_the_stack();
  EXPECT_EQ(fns.size(), std::size_t{4});
  EXPECT_EQ(fns[0](10), 10, "fns[0](10): times 1");
  EXPECT_EQ(fns[1](10), 20, "fns[1](10): times 2");
  EXPECT_EQ(fns[3](10), 40, "fns[3](10): times 4");
}
