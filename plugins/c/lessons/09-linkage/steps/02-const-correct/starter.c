#include <ctype.h>
#include <stddef.h>

/* How often c occurs in s. */
size_t count_char(char *s, char c) {
  size_t n = 0;
  for (; *s; s++) {
    if (*s == c) n++;
  }
  return n;
}

/* A pointer to the first char of s that is not a space. */
char *skip_spaces(char *s) {
  while (*s == ' ') s++;
  return s;
}

/* Makes every letter of s upper case, in place. */
void make_upper(const char *s) {
  for (char *p = (char *)s; *p; p++) *p = (char)toupper((unsigned char)*p);
}
