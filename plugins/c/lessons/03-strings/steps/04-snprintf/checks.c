#include "main.c"
#include "lab.h"

static char *buffer(size_t cap) {
  char *b = malloc(cap);
  memset(b, 'X', cap);
  return b;
}

CHECK("Asha (31) fits in 32 bytes") {
  char *b = buffer(32);
  bool fit = describe(b, 32, "Asha", 31);
  EXPECT_STR(b, "Asha (31)");
  EXPECT(fit, "describe must return true when the whole text fit.");
  free(b);
}

CHECK("The text fits exactly: 9 chars and the terminator in 10 bytes") {
  char *b = buffer(10);
  bool fit = describe(b, 10, "Asha", 31);
  EXPECT_STR(b, "Asha (31)");
  EXPECT(fit, "9 chars plus the terminator fit in 10 bytes: return true.");
  free(b);
}

CHECK("A buffer one byte too small: cut, terminated, false") {
  char *b = buffer(9);
  bool fit = describe(b, 9, "Asha", 31);
  EXPECT_STR(b, "Asha (31");
  EXPECT(!fit, "The text needs 10 bytes and got 9: return false.");
  free(b);
}

CHECK("A long name never writes outside the buffer") {
  char *b = buffer(8);
  bool fit = describe(b, 8, "Bartholomew Fitzgerald", 104);
  EXPECT_STR(b, "Barthol");
  EXPECT(!fit, "The name alone is longer than the buffer: return false.");
  free(b);
}
