#include <limits.h>
#include <stdbool.h>

bool checked_sub(int a, int b, int *out) {
  int diff = a - b;
  if (b > 0 && diff > a) return false;
  if (b < 0 && diff < a) return false;
  *out = diff;
  return true;
}
