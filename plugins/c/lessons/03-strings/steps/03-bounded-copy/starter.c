#include <stddef.h>
#include <string.h>

size_t copy_text(char *dst, size_t cap, const char *src) {
  strncpy(dst, src, cap);
  return strlen(dst);
}
