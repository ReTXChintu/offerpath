#include "main.cpp"
#include "lab.h"

CHECK("drop_negatives removes single negative numbers") {
  std::vector<int> v{3, -1, 4, -5, 9};
  drop_negatives(v);
  EXPECT_EQ(v, std::vector<int>({3, 4, 9}));
}

CHECK("drop_negatives removes negatives that stand next to each other") {
  std::vector<int> v{1, -2, -3, -4, 5, -6, -7};
  drop_negatives(v);
  EXPECT_EQ(v, std::vector<int>({1, 5}), "drop_negatives of {1, -2, -3, -4, 5, -6, -7}. After an erase the next element slides into the erased place: don't step over it");
}

CHECK("drop_negatives: all negative, none negative, empty") {
  std::vector<int> all{-1, -2, -3}, none{1, 2, 3}, empty;
  drop_negatives(all);
  drop_negatives(none);
  drop_negatives(empty);
  EXPECT_EQ(all, std::vector<int>{});
  EXPECT_EQ(none, std::vector<int>({1, 2, 3}));
  EXPECT_EQ(empty, std::vector<int>{});
}

CHECK("remove_word removes every occurrence and shrinks the vector") {
  std::vector<std::string> words{"the", "cat", "and", "the", "hat", "the"};
  remove_word(words, "the");
  EXPECT_EQ(words.size(), std::size_t{3}, "words.size() after removing \"the\" from six words. std::remove alone does not shrink the vector: erase the leftovers");
  EXPECT_EQ(words, std::vector<std::string>({"cat", "and", "hat"}));
}

CHECK("remove_word of a word that is not there changes nothing") {
  std::vector<std::string> words{"a", "b"};
  remove_word(words, "z");
  EXPECT_EQ(words, std::vector<std::string>({"a", "b"}));
}
