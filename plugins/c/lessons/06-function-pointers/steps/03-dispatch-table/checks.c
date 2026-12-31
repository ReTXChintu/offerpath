#include "main.c"
#include "lab.h"

CHECK("The five operations") {
  int out = 0;
  EXPECT(calc('+', 6, 3, &out));
  EXPECT_INT(out, 9, "6 + 3");
  EXPECT(calc('-', 6, 3, &out));
  EXPECT_INT(out, 3, "6 - 3");
  EXPECT(calc('*', 6, 3, &out));
  EXPECT_INT(out, 18, "6 * 3");
  EXPECT(calc('/', 7, 2, &out));
  EXPECT_INT(out, 3, "7 / 2 (integer division)");
  EXPECT(calc('%', 7, 2, &out));
  EXPECT_INT(out, 1, "7 % 2");
}

CHECK("An unknown symbol returns false and leaves *out alone") {
  int out = 123;
  EXPECT(!calc('^', 2, 3, &out), "calc('^', ...) must return false: '^' is not in the table.");
  EXPECT_INT(out, 123, "*out after an unknown symbol");
  EXPECT(!calc('\0', 2, 3, &out), "calc('\\0', ...) must return false.");
}

CHECK("Division by zero is refused, not run") {
  int out = 123;
  EXPECT(!calc('/', 5, 0, &out), "calc('/', 5, 0, &out) must return false.");
  EXPECT(!calc('%', 5, 0, &out), "calc('%', 5, 0, &out) must return false.");
  EXPECT_INT(out, 123, "*out after a refused division");
}

CHECK("Zero is fine on the left, and for the other operations") {
  int out = 123;
  EXPECT(calc('/', 0, 5, &out));
  EXPECT_INT(out, 0, "0 / 5");
  EXPECT(calc('*', 9, 0, &out));
  EXPECT_INT(out, 0, "9 * 0");
}
