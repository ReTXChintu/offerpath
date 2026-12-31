#include <cstddef>
#include <vector>

// Appends a copy of every even number of the original vector to its end.
void append_evens(std::vector<int>& v) {
  const std::size_t original = v.size();
  for (std::size_t i = 0; i < original; i++) {
    if (v[i] % 2 == 0) v.push_back(v[i]);
  }
}
