#include "main.c"
#include "lab.h"

/* A heap buffer full of 'X', so a missing terminator can't hide behind a lucky zero. */
static char *buffer(size_t cap) {
  char *b = malloc(cap ? cap : 1);
  memset(b, 'X', cap ? cap : 1);
  return b;
}

CHECK("A short text is copied whole") {
  char *b = buffer(16);
  size_t n = copy_text(b, 16, "hello");
  EXPECT_STR(b, "hello");
  EXPECT_UINT(n, 5, "the return value for copy_text(buf, 16, \"hello\")");
  free(b);
}

CHECK("A long text is cut and still terminated") {
  char *b = buffer(4);
  size_t n = copy_text(b, 4, "hello");
  EXPECT_CHAR(b[3], '\0', "With cap 4, the 4th byte must be the terminator.");
  EXPECT_STR(b, "hel");
  EXPECT_UINT(n, 5, "The return value is the length of the source (5), so the caller sees it was cut");
  free(b);
}

CHECK("A text that fits exactly") {
  char *b = buffer(6);
  size_t n = copy_text(b, 6, "hello");
  EXPECT_STR(b, "hello");
  EXPECT_UINT(n, 5);
  free(b);
}

CHECK("A text one char too long for the buffer") {
  char *b = buffer(5);
  size_t n = copy_text(b, 5, "hello");
  EXPECT_STR(b, "hell");
  EXPECT_UINT(n, 5);
  free(b);
}

CHECK("cap 1 holds only the terminator, cap 0 writes nothing") {
  char *b = buffer(2);
  size_t n = copy_text(b, 1, "hello");
  EXPECT_CHAR(b[0], '\0', "With cap 1 there is room for the terminator only.");
  EXPECT_CHAR(b[1], 'X', "With cap 1 the second byte must not be written.");
  EXPECT_UINT(n, 5);
  b[0] = 'X';
  n = copy_text(b, 0, "hello");
  EXPECT_CHAR(b[0], 'X', "With cap 0 nothing may be written.");
  EXPECT_UINT(n, 5);
  free(b);
}
