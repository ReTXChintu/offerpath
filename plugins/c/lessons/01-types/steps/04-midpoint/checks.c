#include "main.c"
#include "lab.h"
#include <limits.h>

CHECK("midpoint of small indexes") {
  EXPECT_INT(midpoint(0, 10), 5);
  EXPECT_INT(midpoint(3, 4), 3, "midpoint(3, 4) rounds down to 3");
  EXPECT_INT(midpoint(7, 7), 7);
}

CHECK("midpoint of huge indexes does not overflow") {
  EXPECT_INT(midpoint(2000000000, 2100000000), 2050000000);
  EXPECT_INT(midpoint(INT_MAX - 1, INT_MAX), INT_MAX - 1);
  EXPECT_INT(midpoint(0, INT_MAX), INT_MAX / 2);
}

CHECK("find returns the index of a value that is there") {
  int a[] = {2, 3, 5, 7, 11, 13, 17};
  EXPECT_INT(find(a, 7, 2), 0);
  EXPECT_INT(find(a, 7, 17), 6);
  EXPECT_INT(find(a, 7, 7), 3);
}

CHECK("find returns -1 for a value that is missing") {
  int a[] = {2, 3, 5, 7, 11, 13, 17};
  EXPECT_INT(find(a, 7, 4), -1);
  EXPECT_INT(find(a, 7, 99), -1);
  EXPECT_INT(find(a, 0, 5), -1, "find in an empty array (n is 0)");
}
