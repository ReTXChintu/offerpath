#include "main.c"
#include "lab.h"

CHECK("swap_ints exchanges the two ints") {
  int x = 3, y = 9;
  swap_ints(&x, &y);
  EXPECT_INT(x, 9, "x after swap_ints(&x, &y), where x was 3 and y was 9");
  EXPECT_INT(y, 3, "y after swap_ints(&x, &y), where x was 3 and y was 9");
}

CHECK("swapping a variable with itself keeps its value") {
  int x = 5;
  swap_ints(&x, &x);
  EXPECT_INT(x, 5);
}

CHECK("min_max writes the smallest and the largest") {
  int a[] = {4, -2, 9, 0, 7};
  int lo = 111, hi = 222;
  EXPECT(min_max(a, 5, &lo, &hi), "min_max returns true when there are values");
  EXPECT_INT(lo, -2, "the smallest of {4, -2, 9, 0, 7}, written through min");
  EXPECT_INT(hi, 9, "the largest of {4, -2, 9, 0, 7}, written through max");
}

CHECK("min_max of one value") {
  int a[] = {6};
  int lo = 0, hi = 0;
  EXPECT(min_max(a, 1, &lo, &hi));
  EXPECT_INT(lo, 6);
  EXPECT_INT(hi, 6);
}

CHECK("min_max of nothing returns false and writes nothing") {
  int lo = 111, hi = 222;
  EXPECT(!min_max(NULL, 0, &lo, &hi), "min_max(NULL, 0, ...) must return false");
  EXPECT_INT(lo, 111, "min must stay untouched for n == 0");
  EXPECT_INT(hi, 222, "max must stay untouched for n == 0");
}
