#include "main.cpp"
#include "lab.h"

CHECK("append_evens of {1, 2, 4} is {1, 2, 4, 2, 4}") {
  std::vector<int> v{1, 2, 4};
  append_evens(v);
  EXPECT_EQ(v, std::vector<int>({1, 2, 4, 2, 4}));
}

CHECK("A vector with no spare capacity: the push_back reallocates") {
  std::vector<int> v{2, 3, 6, 7, 8};
  v.shrink_to_fit();
  append_evens(v);
  EXPECT_EQ(v, std::vector<int>({2, 3, 6, 7, 8, 2, 6, 8}),
            "append_evens of {2, 3, 6, 7, 8}. Garbage values mean an iterator kept pointing into the block the vector freed when it grew");
}

CHECK("A vector with plenty of capacity: the added numbers are not visited again") {
  std::vector<int> v;
  v.reserve(64);
  v.assign({4, 5});
  append_evens(v);
  EXPECT_EQ(v, std::vector<int>({4, 5, 4}),
            "append_evens of {4, 5}. Only the numbers that were there before the call are looked at");
}

CHECK("No even numbers, and an empty vector") {
  std::vector<int> odd{1, 3, 5}, empty;
  append_evens(odd);
  append_evens(empty);
  EXPECT_EQ(odd, std::vector<int>({1, 3, 5}));
  EXPECT_EQ(empty, std::vector<int>{});
}

CHECK("A thousand numbers") {
  std::vector<int> v;
  for (int i = 0; i < 1000; i++) v.push_back(i);
  append_evens(v);
  EXPECT_EQ(v.size(), std::size_t{1500});
  EXPECT_EQ(v[1000], 0);
  EXPECT_EQ(v[1499], 998);
}
