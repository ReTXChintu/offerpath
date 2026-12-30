#include <algorithm>
#include <cstddef>
#include <string>
#include <vector>

// Removes every word shorter than min_length; the others keep their order.
void drop_short(std::vector<std::string>& words, std::size_t min_length) {
  std::erase_if(words, [min_length](const std::string& word) { return word.size() < min_length; });
}

// Removes every occurrence of value.
void remove_number(std::vector<int>& numbers, int value) {
  numbers.erase(std::remove(numbers.begin(), numbers.end(), value), numbers.end());
}
