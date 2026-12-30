#include "main.c"
#include "lab.h"

CHECK("count_char takes a pointer to const: it only reads") {
  EXPECT(_Generic(count_char, size_t (*)(const char *, char) : 1, default : 0),
         "count_char must be declared as size_t count_char(const char *s, char c): it never writes to s.");
  char text[] = "banana";
  EXPECT_UINT(count_char(text, 'a'), 3);
  EXPECT_UINT(count_char(text, 'z'), 0);
}

CHECK("skip_spaces takes and returns a pointer to const") {
  EXPECT(_Generic(skip_spaces, const char *(*)(const char *) : 1, default : 0),
         "skip_spaces must be declared as const char *skip_spaces(const char *s): it reads s and returns a position inside it.");
  char text[] = "   hi  ";
  EXPECT_STR((const char *)skip_spaces(text), "hi  ");
  EXPECT_PTR(skip_spaces(text), text + 3, "skip_spaces returns a pointer into the same string, not a copy");
}

CHECK("make_upper takes a plain char *: it writes") {
  EXPECT(_Generic(make_upper, void (*)(char *) : 1, default : 0),
         "make_upper must be declared as void make_upper(char *s): it changes the string, so the pointer can't be const.");
  char text[] = "ship it";
  make_upper(text);
  EXPECT_STR(text, "SHIP IT");
}
