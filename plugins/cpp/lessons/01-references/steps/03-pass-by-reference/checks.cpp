#include "main.cpp"
#include "lab.h"

// The address of what an expression refers to (a temporary's too, while it lives).
template <class T>
const void* address_of(T&& value) { return &value; }

CHECK("add_bonus changes the caller's vector") {
  std::vector<int> scores{10, 20, 30};
  add_bonus(scores, 5);
  EXPECT_EQ(scores, std::vector<int>({15, 25, 35}), "scores after add_bonus(scores, 5), starting from {10, 20, 30}");
}

CHECK("total adds the scores") {
  const std::vector<int> scores{4, 8, 15, 16, 23, 42};
  EXPECT_EQ(total(scores), 108L);
  EXPECT_EQ(total(std::vector<int>{}), 0L, "total of an empty vector");
}

CHECK("total does not copy the vector") {
  const std::vector<int> big(10000, 1);
  int before = lab_alloc_count();
  long sum = total(big);
  int made = lab_alloc_count() - before;
  EXPECT_EQ(sum, 10000L);
  EXPECT_EQ(made, 0, "allocations made by total(big): taking the vector by value copies all 10000 ints");
}

CHECK("longest returns the longest name, the first of equals") {
  const std::vector<std::string> names{"Asha", "Bartholomew", "Kiran", "Christopher"};
  EXPECT_EQ(longest(names), std::string("Bartholomew"));
  EXPECT_EQ(longest(std::vector<std::string>{}), std::string(""), "longest of an empty vector");
}

CHECK("longest returns the element itself, by const reference, with no copy") {
  const std::vector<std::string> names{"Asha", "A name that is long enough to need the heap", "Kiran"};
  EXPECT((std::is_same_v<decltype(longest(names)), const std::string&>),
         "longest must return const std::string& (a reference to the element), not a std::string copy.");
  int before = lab_alloc_count();
  const void* got = address_of(longest(names));
  int made = lab_alloc_count() - before;
  EXPECT_EQ(made, 0, "allocations made by longest(names): it must not copy the vector or the name");
  EXPECT(got == &names[1], "longest must return a reference to names[1] itself.");
}
