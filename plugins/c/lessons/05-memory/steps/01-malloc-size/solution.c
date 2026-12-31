#include <stdlib.h>

int *make_range(int n) {
  if (n <= 0) return NULL;
  int *a = malloc(n * sizeof *a);
  if (!a) return NULL;
  for (int i = 0; i < n; i++) a[i] = i;
  return a;
}
