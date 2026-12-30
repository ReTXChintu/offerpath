#include <stddef.h>
#include <string.h>

size_t append_text(char *dst, size_t cap, const char *src) {
  size_t have = strlen(dst);
  size_t add = strlen(src);
  if (have + 1 < cap) {
    size_t room = cap - have - 1;
    size_t n = add < room ? add : room;
    memcpy(dst + have, src, n);
    dst[have + n] = '\0';
  }
  return have + add;
}
