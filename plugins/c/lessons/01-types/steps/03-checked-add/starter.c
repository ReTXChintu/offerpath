#include <limits.h>
#include <stdbool.h>

bool checked_add(int a, int b, int *out) {
  int sum = a + b;
  if (b > 0 && sum < a) return false;
  if (b < 0 && sum > a) return false;
  *out = sum;
  return true;
}
