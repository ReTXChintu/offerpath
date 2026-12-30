#include "main.cpp"
#include "lab.h"

using Words = std::vector<std::string>;

CHECK("drop_short removes single short words") {
  Words words{"alpha", "to", "gamma", "of", "delta"};
  drop_short(words, 3);
  EXPECT_EQ(words, Words({"alpha", "gamma", "delta"}));
}

CHECK("drop_short removes short words that stand next to each other") {
  Words words{"start", "a", "b", "c", "middle", "d", "e"};
  drop_short(words, 2);
  EXPECT_EQ(words, Words({"start", "middle"}), "drop_short of {start, a, b, c, middle, d, e} with a minimum of 2. After an erase the next element slides into the erased place: don't step over it");
}

CHECK("drop_short: all short, none short, empty") {
  Words all{"a", "b"}, none{"long", "words"}, empty;
  drop_short(all, 5);
  drop_short(none, 2);
  drop_short(empty, 2);
  EXPECT_EQ(all, Words{});
  EXPECT_EQ(none, Words({"long", "words"}));
  EXPECT_EQ(empty, Words{});
}

CHECK("remove_number removes every occurrence and shrinks the vector") {
  std::vector<int> numbers{7, 1, 7, 2, 7, 3};
  remove_number(numbers, 7);
  EXPECT_EQ(numbers.size(), std::size_t{3}, "numbers.size() after removing 7 from six numbers. std::remove alone does not shrink the vector: erase the leftovers");
  EXPECT_EQ(numbers, std::vector<int>({1, 2, 3}));
}

CHECK("remove_number of a value that is not there changes nothing") {
  std::vector<int> numbers{1, 2};
  remove_number(numbers, 9);
  EXPECT_EQ(numbers, std::vector<int>({1, 2}));
}
