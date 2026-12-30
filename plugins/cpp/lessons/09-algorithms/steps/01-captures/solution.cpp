#include <functional>
#include <vector>

// A function that returns start + 1, then start + 2, ...
std::function<int()> make_counter(int start) {
  int count = start;
  return [count]() mutable { return ++count; };
}

// n functions: the one at index i multiplies its argument by i + 1.
std::vector<std::function<int(int)>> make_multipliers(int n) {
  std::vector<std::function<int(int)>> fns;
  for (int factor = 1; factor <= n; factor++) {
    fns.push_back([factor](int x) { return x * factor; });
  }
  return fns;
}
