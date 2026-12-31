#include "main.c"
#include "lab.h"

CHECK("SQUARE works for an expression as its argument") {
  EXPECT_INT(SQUARE(3), 9);
  EXPECT_INT(SQUARE(1 + 2), 9, "SQUARE(1 + 2)");
  EXPECT_INT(SQUARE(5 - 1), 16, "SQUARE(5 - 1)");
}

CHECK("SQUARE works inside a larger expression") {
  EXPECT_INT(100 / SQUARE(5), 4, "100 / SQUARE(5)");
  EXPECT_INT(-SQUARE(3), -9, "-SQUARE(3)");
}

CHECK("DOUBLE works for an expression, and inside one") {
  EXPECT_INT(DOUBLE(4), 8);
  EXPECT_INT(DOUBLE(3) * 5, 30, "DOUBLE(3) * 5");
  EXPECT_INT(DOUBLE(1 << 2), 8, "DOUBLE(1 << 2)");
  EXPECT_INT(10 - DOUBLE(2), 6, "10 - DOUBLE(2)");
}

CHECK("max_int returns the larger value") {
  EXPECT_INT(max_int(3, 9), 9);
  EXPECT_INT(max_int(9, 3), 9);
  EXPECT_INT(max_int(-4, -7), -4);
  EXPECT_INT(max_int(5, 5), 5);
}

CHECK("max_int evaluates each argument exactly once") {
  int i = 5, j = 3;
  int m = max_int(i++, j++);
  EXPECT_INT(m, 5, "max_int(i++, j++) with i = 5 and j = 3");
  EXPECT_INT(i, 6, "i after max_int(i++, j++): incremented once");
  EXPECT_INT(j, 4, "j after max_int(i++, j++): incremented once");
}
