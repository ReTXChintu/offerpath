#include <ctype.h>
#include <stddef.h>

/* How often c occurs in s. */
size_t count_char(const char *s, char c) {
  size_t n = 0;
  for (; *s; s++) {
    if (*s == c) n++;
  }
  return n;
}

/* A pointer to the first char of s that is not a space. */
const char *skip_spaces(const char *s) {
  while (*s == ' ') s++;
  return s;
}

/* Makes every letter of s upper case, in place. */
void make_upper(char *s) {
  for (char *p = s; *p; p++) *p = (char)toupper((unsigned char)*p);
}
