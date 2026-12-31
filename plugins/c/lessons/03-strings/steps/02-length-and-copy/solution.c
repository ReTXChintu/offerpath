#include <stddef.h>
#include <stdlib.h>

size_t str_len(const char *s) {
  size_t n = 0;
  while (s[n] != '\0') n++;
  return n;
}

char *str_copy(const char *s) {
  size_t n = str_len(s);
  char *copy = malloc(n + 1);
  if (!copy) return NULL;
  for (size_t i = 0; i <= n; i++) copy[i] = s[i];
  return copy;
}
