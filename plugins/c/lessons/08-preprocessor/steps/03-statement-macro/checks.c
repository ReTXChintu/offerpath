#include "main.c"
#include "lab.h"

CHECK("SWAP_INT exchanges two ints") {
  int x = 1, y = 2;
  SWAP_INT(x, y);
  EXPECT_INT(x, 2);
  EXPECT_INT(y, 1);
}

CHECK("SWAP_INT is one statement: it works in an if with an else") {
  int lo = 9, hi = 4, swapped = 0;
  if (lo > hi)
    SWAP_INT(lo, hi);
  else
    swapped = -1;
  EXPECT_INT(lo, 4, "lo after sorting the pair (9, 4)");
  EXPECT_INT(hi, 9, "hi after sorting the pair (9, 4)");
  EXPECT_INT(swapped, 0, "The else branch must not run when the if branch did");
}

CHECK("SWAP_INT does nothing when the if is false") {
  int lo = 1, hi = 2, other = 0;
  if (lo > hi)
    SWAP_INT(lo, hi);
  else
    other = 1;
  EXPECT_INT(lo, 1);
  EXPECT_INT(hi, 2);
  EXPECT_INT(other, 1);
}

CHECK("ARRAY_LEN counts the elements") {
  int five[5] = {0};
  double three[] = {1.0, 2.0, 3.0};
  char word[] = "hey";
  EXPECT_UINT(ARRAY_LEN(five), 5);
  EXPECT_UINT(ARRAY_LEN(three), 3);
  EXPECT_UINT(ARRAY_LEN(word), 4, "ARRAY_LEN of a char array holding \"hey\": three letters and the terminator");
}

CHECK("ARRAY_LEN works inside a larger expression") {
  int four[4] = {0};
  EXPECT_UINT(ARRAY_LEN(four) * 2, 8, "ARRAY_LEN(four) * 2");
  EXPECT_UINT(10 % ARRAY_LEN(four), 2, "10 % ARRAY_LEN(four)");
  EXPECT_UINT(100 / ARRAY_LEN(four), 25, "100 / ARRAY_LEN(four)");
}
