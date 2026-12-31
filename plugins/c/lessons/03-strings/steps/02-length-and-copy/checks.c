#include "main.c"
#include "lab.h"

CHECK("str_len counts the chars before the terminator") {
  EXPECT_UINT(str_len("hello"), 5);
  EXPECT_UINT(str_len("a"), 1);
  EXPECT_UINT(str_len(""), 0, "str_len(\"\"): an empty string has length 0");
  EXPECT_UINT(str_len("two words"), 9);
}

CHECK("str_copy returns a new string with the same text") {
  const char *original = "hello";
  char *copy = str_copy(original);
  EXPECT_NOT_NULL(copy);
  EXPECT(copy != original, "str_copy must return new memory, not the pointer it was given.");
  EXPECT_STR(copy, "hello");
  free(copy);
}

CHECK("The copy has room for the terminator: length + 1 bytes") {
  char *copy = str_copy("Asha");
  EXPECT_NOT_NULL(copy);
  long size = lab_block_size(copy);
  free(copy);
  EXPECT_INT(size, 5, "the size of the block str_copy(\"Asha\") allocates");
}

CHECK("The copy is independent of the original") {
  char text[] = "abc";
  char *copy = str_copy(text);
  EXPECT_NOT_NULL(copy);
  text[0] = 'X';
  int kept = copy[0] == 'a';
  free(copy);
  EXPECT(kept, "Changing the original after the copy must not change the copy.");
}

CHECK("An empty string copies to an empty string") {
  char *copy = str_copy("");
  EXPECT_NOT_NULL(copy);
  EXPECT_STR(copy, "");
  free(copy);
}
