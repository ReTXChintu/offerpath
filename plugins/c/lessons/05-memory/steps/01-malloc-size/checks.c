#include "main.c"
#include "lab.h"

CHECK("make_range(5) is 0 1 2 3 4") {
  int *a = make_range(5);
  EXPECT_NOT_NULL(a);
  int want[] = {0, 1, 2, 3, 4};
  EXPECT_MEM(a, want, sizeof want, "The five ints must be 0, 1, 2, 3, 4.");
  free(a);
}

CHECK("The block has room for n ints") {
  int *a = make_range(100);
  EXPECT_NOT_NULL(a);
  long size = lab_block_size(a);
  int last = a[99];
  free(a);
  EXPECT_INT(size, 100 * (long)sizeof(int), "the size in bytes of the block for make_range(100)");
  EXPECT_INT(last, 99);
}

CHECK("make_range(1) is one int") {
  int *a = make_range(1);
  EXPECT_NOT_NULL(a);
  int first = a[0];
  free(a);
  EXPECT_INT(first, 0);
}

CHECK("Zero or a negative count gives NULL") {
  EXPECT_NULL(make_range(0));
  EXPECT_NULL(make_range(-3));
}
