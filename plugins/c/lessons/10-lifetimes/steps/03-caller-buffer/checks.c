#include "main.c"
#include "lab.h"

CHECK("ordinal writes into the caller's buffer and returns it") {
  char buf[16] = "????";
  char *out = ordinal(1, buf, sizeof buf);
  EXPECT_PTR(out, buf, "ordinal must return the buffer it was given, not memory of its own");
  EXPECT_STR(buf, "1st");
}

CHECK("The suffixes: 1st 2nd 3rd 4th 11th 12th 13th 21st 22nd 112th") {
  static const struct { int n; const char *want; } cases[] = {
    {1, "1st"}, {2, "2nd"}, {3, "3rd"}, {4, "4th"}, {11, "11th"}, {12, "12th"}, {13, "13th"},
    {21, "21st"}, {22, "22nd"}, {100, "100th"}, {101, "101st"}, {112, "112th"}, {0, "0th"},
  };
  for (size_t i = 0; i < sizeof cases / sizeof cases[0]; i++) {
    char buf[16] = "";
    ordinal(cases[i].n, buf, sizeof buf);
    EXPECT_STR(buf, cases[i].want);
  }
}

CHECK("Two results can be used at the same time") {
  char a[8], b[8];
  char *first = ordinal(1, a, sizeof a);
  char *second = ordinal(2, b, sizeof b);
  EXPECT(first != second, "Two calls with two buffers must return two different pointers. A static buffer inside the function is shared by every call.");
  EXPECT_STR(first, "1st", "The first result must still be \"1st\" after the second call");
  EXPECT_STR(second, "2nd");
}

CHECK("A buffer that is too small gives NULL and is not overrun") {
  char *small = malloc(3);
  memset(small, 'X', 3);
  char *out = ordinal(23, small, 3); /* "23rd" needs 5 bytes */
  free(small);
  EXPECT_NULL(out, "ordinal(23, buf, 3): \"23rd\" does not fit in 3 bytes, so the result must be NULL");
}

CHECK("A buffer that fits exactly") {
  char exact[4] = "";
  EXPECT_PTR(ordinal(3, exact, sizeof exact), exact, "\"3rd\" and its terminator fit in 4 bytes");
  EXPECT_STR(exact, "3rd");
}
