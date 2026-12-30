#include "main.c"
#include "lab.h"

/* The arrays are on the heap, so the checked heap sees a write outside them. */
static int *numbers(size_t n) {
  int *a = malloc(n * sizeof *a);
  for (size_t i = 0; i < n; i++) a[i] = (int)(i + 1) * 10;
  return a;
}

CHECK("sum_range adds [begin, end)") {
  int *a = numbers(4); /* 10 20 30 40 */
  int total = sum_range(a, a + 4);
  int middle = sum_range(a + 1, a + 3);
  free(a);
  EXPECT_INT(total, 100, "sum_range(a, a + 4) for {10, 20, 30, 40}");
  EXPECT_INT(middle, 50, "sum_range(a + 1, a + 3) for {10, 20, 30, 40}: 20 + 30");
}

CHECK("An empty range sums to 0") {
  int *a = numbers(2);
  int total = sum_range(a + 1, a + 1);
  free(a);
  EXPECT_INT(total, 0, "sum_range(p, p): begin == end is an empty range");
}

CHECK("reverse turns 10 20 30 40 50 around") {
  int *a = numbers(5);
  reverse(a, 5);
  int want[] = {50, 40, 30, 20, 10};
  int same = memcmp(a, want, sizeof want) == 0;
  int first = a[0], last = a[4];
  free(a);
  EXPECT_INT(first, 50, "a[0] after reverse");
  EXPECT_INT(last, 10, "a[4] after reverse");
  EXPECT(same, "After reverse the array must be 50 40 30 20 10.");
}

CHECK("reverse with an even count, with one element and with none") {
  int *a = numbers(4);
  reverse(a, 4);
  int first = a[0], second = a[1];
  reverse(a, 1);
  int still = a[0];
  reverse(a, 0);
  free(a);
  EXPECT_INT(first, 40, "a[0] after reversing {10, 20, 30, 40}");
  EXPECT_INT(second, 30, "a[1] after reversing {10, 20, 30, 40}");
  EXPECT_INT(still, 40, "reverse(a, 1) must leave the one element alone");
}
