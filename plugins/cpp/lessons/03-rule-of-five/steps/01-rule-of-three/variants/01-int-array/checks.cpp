#include "main.cpp"
#include "lab.h"

static Scores counting(std::size_t count, int first) {
  Scores s(count);
  for (std::size_t i = 0; i < count; i++) s.at(i) = first + static_cast<int>(i);
  return s;
}

CHECK("A copy has the same numbers in an array of its own") {
  Scores a = counting(4, 10);
  Scores b = a;
  EXPECT_EQ(b.count(), std::size_t{4});
  EXPECT_EQ(b.at(0), 10);
  EXPECT_EQ(b.at(3), 13);
  b.at(0) = -1;
  EXPECT_EQ(a.at(0), 10, "a.at(0) after changing the copy: the copy must have its own array");
}

CHECK("Assignment copies the numbers and the count") {
  Scores a = counting(6, 100);
  Scores b(2);
  b = a;
  EXPECT_EQ(b.count(), std::size_t{6}, "b.count() after b = a, where a has 6 numbers and b had 2");
  EXPECT_EQ(b.at(5), 105);
  b.at(5) = 0;
  EXPECT_EQ(a.at(5), 105, "a.at(5) after changing b: assignment must make a deep copy");
}

CHECK("Assignment frees the array the object had before") {
  int before = lab_live_bytes();
  {
    Scores a = counting(4, 1);
    Scores b(500);
    b = a;
    EXPECT_EQ(lab_live_bytes() - before, 32, "bytes still allocated after b = a (two arrays of 4 ints): the old 500-int array of b must be deleted");
  }
  EXPECT_ALL_FREED();
}

CHECK("Assigning to itself changes nothing, and assignments chain") {
  Scores a = counting(3, 7);
  Scores& same = a;
  a = same;
  EXPECT_EQ(a.count(), std::size_t{3});
  EXPECT_EQ(a.at(2), 9, "a.at(2) after a = a");
  Scores b(1), c(1);
  c = b = a;
  EXPECT_EQ(c.at(0), 7);
  EXPECT((std::is_same_v<decltype(a = b), Scores&>), "operator= must return Scores& (return *this).");
}
