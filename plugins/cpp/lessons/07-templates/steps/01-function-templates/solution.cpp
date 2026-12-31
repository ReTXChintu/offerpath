#include <cstddef>
#include <vector>

// The larger of two values.
template <typename T>
const T& max_of(const T& a, const T& b) {
  return a < b ? b : a;
}

// The sum of the elements.
template <typename Container>
typename Container::value_type sum_of(const Container& items) {
  typename Container::value_type total{};
  for (const auto& item : items) total += item;
  return total;
}

// The number of elements of an array.
template <typename T, std::size_t N>
std::size_t length_of(const T (&)[N]) {
  return N;
}
