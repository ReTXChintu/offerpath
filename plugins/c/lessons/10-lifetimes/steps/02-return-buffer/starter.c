#include <stdio.h>
#include <stdlib.h>

/* Returns "name-n". */
char *make_label(const char *name, int n) {
  char buf[64];
  snprintf(buf, sizeof buf, "%s-%d", name, n);
  return buf;
}
