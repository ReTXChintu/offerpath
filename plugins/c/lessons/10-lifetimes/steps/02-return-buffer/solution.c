#include <stdio.h>
#include <stdlib.h>

/* Returns "name-n" in a new block. The caller frees it. */
char *make_label(const char *name, int n) {
  int len = snprintf(NULL, 0, "%s-%d", name, n);
  if (len < 0) return NULL;
  char *out = malloc((size_t)len + 1);
  if (!out) return NULL;
  snprintf(out, (size_t)len + 1, "%s-%d", name, n);
  return out;
}
