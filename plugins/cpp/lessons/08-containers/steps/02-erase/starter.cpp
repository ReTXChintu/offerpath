#include <algorithm>
#include <string>
#include <vector>

// Removes every negative number; the others keep their order.
void drop_negatives(std::vector<int>& v) {
  for (auto it = v.begin(); it != v.end(); ++it) {
    if (*it < 0) v.erase(it);
  }
}

// Removes every occurrence of word.
void remove_word(std::vector<std::string>& words, const std::string& word) {
  std::remove(words.begin(), words.end(), word);
}
