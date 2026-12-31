#include "main.cpp"
#include "lab.h"

static Buffer filled(std::size_t size, char first) {
  Buffer b(size);
  for (std::size_t i = 0; i < size; i++) b.at(i) = static_cast<char>(first + static_cast<char>(i));
  return b;
}

CHECK("A copy has the same bytes in a block of its own") {
  Buffer a = filled(4, 'a');
  Buffer b = a;
  EXPECT_EQ(b.size(), std::size_t{4});
  EXPECT_EQ(b.at(0), 'a');
  EXPECT_EQ(b.at(3), 'd');
  b.at(0) = 'X';
  EXPECT_EQ(a.at(0), 'a', "a.at(0) after changing the copy: the copy must have its own block");
}

CHECK("Assignment copies the bytes and the size") {
  Buffer a = filled(6, 'k');
  Buffer b(2);
  b = a;
  EXPECT_EQ(b.size(), std::size_t{6}, "b.size() after b = a, where a has 6 bytes and b had 2");
  EXPECT_EQ(b.at(5), 'p');
  b.at(5) = '!';
  EXPECT_EQ(a.at(5), 'p', "a.at(5) after changing b: assignment must make a deep copy");
}

CHECK("Assignment frees the block the object had before") {
  int before = lab_live_bytes();
  {
    Buffer a = filled(8, 'a');
    Buffer b(1000);
    b = a;
    EXPECT_EQ(lab_live_bytes() - before, 16, "bytes still allocated after b = a (two buffers of 8): the old 1000-byte block of b must be deleted");
  }
  EXPECT_ALL_FREED();
}

CHECK("Assigning a buffer to itself changes nothing") {
  Buffer a = filled(5, 'v');
  Buffer& same = a;
  a = same;
  EXPECT_EQ(a.size(), std::size_t{5});
  EXPECT_EQ(a.at(0), 'v', "a.at(0) after a = a");
  EXPECT_EQ(a.at(4), 'z', "a.at(4) after a = a");
}

CHECK("Assignments can be chained: a = b = c") {
  Buffer a(1), b(1);
  Buffer c = filled(3, 'x');
  a = b = c;
  EXPECT_EQ(a.size(), std::size_t{3});
  EXPECT_EQ(a.at(2), 'z');
  EXPECT((std::is_same_v<decltype(a = b), Buffer&>), "operator= must return Buffer& (return *this).");
}
