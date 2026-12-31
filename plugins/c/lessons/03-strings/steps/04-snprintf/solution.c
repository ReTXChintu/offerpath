#include <stdbool.h>
#include <stddef.h>
#include <stdio.h>

bool describe(char *out, size_t cap, const char *name, int age) {
  int n = snprintf(out, cap, "%s (%d)", name, age);
  return n >= 0 && (size_t)n < cap;
}
