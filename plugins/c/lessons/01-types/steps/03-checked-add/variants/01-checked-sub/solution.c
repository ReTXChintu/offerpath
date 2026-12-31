#include <limits.h>
#include <stdbool.h>

bool checked_sub(int a, int b, int *out) {
  if (b < 0 && a > INT_MAX + b) return false;
  if (b > 0 && a < INT_MIN + b) return false;
  *out = a - b;
  return true;
}
