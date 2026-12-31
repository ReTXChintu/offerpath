#include <stdbool.h>
#include <stddef.h>

void swap_ints(int *a, int *b) {
  int tmp = *a;
  *a = *b;
  *b = tmp;
}

bool min_max(const int *a, size_t n, int *min, int *max) {
  if (n == 0) return false;
  int lo = a[0], hi = a[0];
  for (size_t i = 1; i < n; i++) {
    if (a[i] < lo) lo = a[i];
    if (a[i] > hi) hi = a[i];
  }
  *min = lo;
  *max = hi;
  return true;
}
