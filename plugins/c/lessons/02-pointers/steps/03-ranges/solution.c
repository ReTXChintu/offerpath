#include <stddef.h>

int sum_range(const int *begin, const int *end) {
  int total = 0;
  for (const int *p = begin; p != end; p++) total += *p;
  return total;
}

void reverse(int *a, size_t n) {
  if (n == 0) return;
  int *left = a;
  int *right = a + n - 1;
  while (left < right) {
    int tmp = *left;
    *left = *right;
    *right = tmp;
    left++;
    right--;
  }
}
