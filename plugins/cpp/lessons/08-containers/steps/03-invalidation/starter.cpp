#include <vector>

// Appends a copy of every even number of the original vector to its end.
void append_evens(std::vector<int>& v) {
  for (auto it = v.begin(); it != v.end(); ++it) {
    if (*it % 2 == 0) v.push_back(*it);
  }
}
