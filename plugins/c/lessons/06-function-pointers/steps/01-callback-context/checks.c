#include "main.c"
#include "lab.h"

static void record(int value, void *ctx) {
  int **next = ctx;
  *(*next)++ = value;
}

CHECK("for_each visits every element in order and passes the context on") {
  int a[] = {4, 8, 15, 16};
  int seen[4] = {0};
  int *next = seen;
  for_each(a, 4, record, &next);
  EXPECT_INT(next - seen, 4, "the number of calls for an array of 4");
  EXPECT_MEM(seen, a, sizeof a, "The callback must get the values in order: 4, 8, 15, 16.");
}

CHECK("count_above uses the limit and the count of its own Tally") {
  Tally t = {.limit = 3, .count = 0};
  count_above(5, &t);
  count_above(3, &t);
  count_above(4, &t);
  EXPECT_INT(t.count, 2, "t.count after count_above(5), (3), (4) with limit 3");
}

CHECK("Two tallies don't share anything") {
  Tally low = {.limit = 0, .count = 0}, high = {.limit = 100, .count = 0};
  int a[] = {1, 50, 200};
  for_each(a, 3, count_above, &low);
  for_each(a, 3, count_above, &high);
  EXPECT_INT(low.count, 3, "values above 0 in {1, 50, 200}");
  EXPECT_INT(high.count, 1, "values above 100 in {1, 50, 200}");
}

CHECK("count_over returns the count for its own limit, every time") {
  int a[] = {12, 5, 30, 7, 11};
  EXPECT_INT(count_over(a, 5, 10), 3, "count_over({12, 5, 30, 7, 11}, 5, 10)");
  EXPECT_INT(count_over(a, 5, 10), 3, "the same call a second time");
  EXPECT_INT(count_over(a, 5, 6), 4, "count_over({12, 5, 30, 7, 11}, 5, 6)");
  EXPECT_INT(count_over(a, 0, 6), 0, "count_over of an empty array");
}
