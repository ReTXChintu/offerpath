#include "main.c"
#include "lab.h"
#include <limits.h>

CHECK("7 - 3 is 4, and 3 - 7 is -4") {
  int out = 0;
  EXPECT(checked_sub(7, 3, &out), "checked_sub(7, 3, &out) must return true: the difference fits.");
  EXPECT_INT(out, 4);
  EXPECT(checked_sub(3, 7, &out), "checked_sub(3, 7, &out) must return true.");
  EXPECT_INT(out, -4);
}

CHECK("The limits themselves are fine") {
  int out = 0;
  EXPECT(checked_sub(INT_MIN, 0, &out), "INT_MIN - 0 fits.");
  EXPECT_INT(out, INT_MIN);
  EXPECT(checked_sub(INT_MAX, INT_MAX, &out), "INT_MAX - INT_MAX fits: it is 0.");
  EXPECT_INT(out, 0);
  EXPECT(checked_sub(-1, INT_MAX, &out), "-1 - INT_MAX fits: it is INT_MIN.");
  EXPECT_INT(out, INT_MIN);
}

CHECK("INT_MAX - (-1) is refused, with no undefined behaviour") {
  int out = 42;
  EXPECT(!checked_sub(INT_MAX, -1, &out), "INT_MAX - (-1) does not fit: return false.");
  EXPECT(!checked_sub(0, INT_MIN, &out), "0 - INT_MIN does not fit: return false.");
  EXPECT_INT(out, 42, "*out must stay unchanged when the difference does not fit");
}

CHECK("INT_MIN - 1 is refused too") {
  int out = 42;
  EXPECT(!checked_sub(INT_MIN, 1, &out), "INT_MIN - 1 does not fit: return false.");
  EXPECT(!checked_sub(-2000000000, 2000000000, &out), "-2000000000 - 2000000000 does not fit.");
  EXPECT_INT(out, 42, "*out must stay unchanged when the difference does not fit");
}
