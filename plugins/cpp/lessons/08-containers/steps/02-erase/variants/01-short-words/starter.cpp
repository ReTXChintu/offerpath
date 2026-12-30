#include <algorithm>
#include <cstddef>
#include <string>
#include <vector>

// Removes every word shorter than min_length; the others keep their order.
void drop_short(std::vector<std::string>& words, std::size_t min_length) {
  for (auto it = words.begin(); it != words.end(); ++it) {
    if (it->size() < min_length) words.erase(it);
  }
}

// Removes every occurrence of value.
void remove_number(std::vector<int>& numbers, int value) {
  std::remove(numbers.begin(), numbers.end(), value);
}
