#include "main.c"
#include "lab.h"

/* A heap buffer of cap bytes that starts with `text`; the rest is 'X'. */
static char *buffer(size_t cap, const char *text) {
  char *b = malloc(cap);
  memset(b, 'X', cap);
  strcpy(b, text);
  return b;
}

CHECK("A short text is appended whole") {
  char *b = buffer(16, "foo");
  size_t n = append_text(b, 16, "bar");
  EXPECT_STR(b, "foobar");
  EXPECT_UINT(n, 6, "the return value: 3 chars were there, 3 were appended");
  free(b);
}

CHECK("A long text is cut and still terminated") {
  char *b = buffer(8, "foo");
  size_t n = append_text(b, 8, "barbaz");
  EXPECT_STR(b, "foobarb");
  EXPECT_UINT(n, 9, "The return value is the length the full text would have (3 + 6), so the caller sees it was cut");
  free(b);
}

CHECK("A text that fits exactly") {
  char *b = buffer(7, "foo");
  size_t n = append_text(b, 7, "bar");
  EXPECT_STR(b, "foobar");
  EXPECT_UINT(n, 6);
  free(b);
}

CHECK("A full buffer takes nothing more") {
  char *b = buffer(4, "foo");
  size_t n = append_text(b, 4, "bar");
  EXPECT_STR(b, "foo");
  EXPECT_UINT(n, 6);
  free(b);
}

CHECK("Appending an empty text changes nothing") {
  char *b = buffer(8, "foo");
  size_t n = append_text(b, 8, "");
  EXPECT_STR(b, "foo");
  EXPECT_UINT(n, 3);
  free(b);
}
