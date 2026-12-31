#include <cstddef>
#include <vector>

// The larger of two values.
int max_of(int a, int b) {
  return a < b ? b : a;
}

// The sum of the elements.
int sum_of(const std::vector<int>& items) {
  int total = 0;
  for (int item : items) total += item;
  return total;
}

// The number of elements of an array.
std::size_t length_of(const int* array) {
  return sizeof(array) / sizeof(array[0]);
}
