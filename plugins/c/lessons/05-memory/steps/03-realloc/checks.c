#include "main.c"
#include "lab.h"

CHECK("Pushing 10 values keeps them in order") {
  IntList l = {0};
  for (int i = 0; i < 10; i++) EXPECT(list_push(&l, i * i), "list_push must return true when there is memory.");
  EXPECT_UINT(l.len, 10);
  EXPECT(l.cap >= 10, "The capacity must be at least the length.");
  int third = l.data[3], last = l.data[9];
  list_free(&l);
  EXPECT_INT(third, 9, "l.data[3] after pushing 0, 1, 4, 9, ...");
  EXPECT_INT(last, 81, "l.data[9]");
}

CHECK("The capacity doubles: 1000 pushes need only a few reallocations") {
  IntList l = {0};
  int before = lab_realloc_count();
  for (int i = 0; i < 1000; i++) list_push(&l, i);
  int grew = lab_realloc_count() - before;
  size_t len = l.len;
  list_free(&l);
  EXPECT_UINT(len, 1000);
  EXPECT(grew <= 12, "1000 pushes must not call realloc more than about 9 times (4, 8, 16, ... 1024). Double the capacity when the list is full.");
}

CHECK("list_reserve makes room once") {
  IntList l = {0};
  EXPECT(list_reserve(&l, 100), "list_reserve(&l, 100) must return true.");
  EXPECT(l.cap >= 100, "After list_reserve(&l, 100) the capacity is at least 100.");
  EXPECT_INT(lab_block_size(l.data), (long)(l.cap * sizeof(int)), "the bytes behind l.data");
  int before = lab_realloc_count();
  for (int i = 0; i < 100; i++) list_push(&l, i);
  int grew = lab_realloc_count() - before;
  list_free(&l);
  EXPECT_INT(grew, 0, "reallocations during 100 pushes after list_reserve(&l, 100)");
}

CHECK("When memory can't be had, the list stays as it was") {
  IntList l = {0};
  list_push(&l, 7);
  list_push(&l, 8);
  int *data = l.data;
  size_t cap = l.cap;
  /* 512 million ints: more than this sandbox will ever give. */
  bool ok = list_reserve(&l, (size_t)1 << 29);
  EXPECT(!ok, "list_reserve must return false when realloc fails.");
  EXPECT_NOT_NULL(l.data, "After a failed list_reserve, l.data must still point to the numbers. Assigning realloc's NULL straight to l.data loses them (and leaks the block).");
  EXPECT_PTR(l.data, data, "l.data must be unchanged after a failed list_reserve");
  EXPECT_UINT(l.cap, cap, "l.cap must be unchanged after a failed list_reserve");
  EXPECT_UINT(l.len, 2);
  EXPECT_INT(l.data[1], 8);
  EXPECT(list_push(&l, 9), "The list must still work after a failed list_reserve.");
  list_free(&l);
}
