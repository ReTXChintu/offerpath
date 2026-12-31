#include <stddef.h>
#include <string.h>

size_t append_text(char *dst, size_t cap, const char *src) {
  strncat(dst, src, cap);
  return strlen(dst);
}
