#include <stddef.h>
#include <string.h>

size_t copy_text(char *dst, size_t cap, const char *src) {
  size_t len = strlen(src);
  if (cap > 0) {
    size_t n = len < cap - 1 ? len : cap - 1;
    memcpy(dst, src, n);
    dst[n] = '\0';
  }
  return len;
}
