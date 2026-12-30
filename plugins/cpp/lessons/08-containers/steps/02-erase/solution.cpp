#include <algorithm>
#include <string>
#include <vector>

// Removes every negative number; the others keep their order.
void drop_negatives(std::vector<int>& v) {
  v.erase(std::remove_if(v.begin(), v.end(), [](int x) { return x < 0; }), v.end());
}

// Removes every occurrence of word.
void remove_word(std::vector<std::string>& words, const std::string& word) {
  words.erase(std::remove(words.begin(), words.end(), word), words.end());
}
