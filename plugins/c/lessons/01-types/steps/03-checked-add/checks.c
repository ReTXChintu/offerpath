#include "main.c"
#include "lab.h"
#include <limits.h>

CHECK("2 + 3 is 5") {
  int out = 0;
  EXPECT(checked_add(2, 3, &out), "checked_add(2, 3, &out) must return true: the sum fits.");
  EXPECT_INT(out, 5);
}

CHECK("Negative numbers add up too") {
  int out = 0;
  EXPECT(checked_add(-7, 3, &out), "checked_add(-7, 3, &out) must return true.");
  EXPECT_INT(out, -4);
  EXPECT(checked_add(-5, -6, &out), "checked_add(-5, -6, &out) must return true.");
  EXPECT_INT(out, -11);
}

CHECK("The limits themselves are fine") {
  int out = 0;
  EXPECT(checked_add(INT_MAX, 0, &out), "INT_MAX + 0 fits.");
  EXPECT_INT(out, INT_MAX);
  EXPECT(checked_add(INT_MAX - 1, 1, &out), "(INT_MAX - 1) + 1 fits.");
  EXPECT_INT(out, INT_MAX);
  EXPECT(checked_add(INT_MIN, INT_MAX, &out), "INT_MIN + INT_MAX fits: it is -1.");
  EXPECT_INT(out, -1);
}

CHECK("INT_MAX + 1 is refused, with no undefined behaviour") {
  int out = 42;
  EXPECT(!checked_add(INT_MAX, 1, &out), "INT_MAX + 1 does not fit: return false.");
  EXPECT_INT(out, 42, "*out must stay unchanged when the sum does not fit");
}

CHECK("INT_MIN + (-1) is refused too") {
  int out = 42;
  EXPECT(!checked_add(INT_MIN, -1, &out), "INT_MIN + (-1) does not fit: return false.");
  EXPECT(!checked_add(-2000000000, -2000000000, &out), "-2000000000 + -2000000000 does not fit.");
  EXPECT_INT(out, 42, "*out must stay unchanged when the sum does not fit");
}
