#include <ctype.h>
#include <stdlib.h>
#include <string.h>

/* Returns a new string: s in upper case, with '!' at the end. The caller frees it. */
char *shout(const char *s) {
  size_t n = strlen(s);
  char *upper = malloc(n + 1);
  if (!upper) return NULL;
  for (size_t i = 0; i < n; i++) upper[i] = (char)toupper((unsigned char)s[i]);
  upper[n] = '\0';

  char *out = malloc(n + 2);
  if (!out) {
    free(upper);
    return NULL;
  }
  memcpy(out, upper, n);
  out[n] = '!';
  out[n + 1] = '\0';
  free(upper);
  return out;
}
