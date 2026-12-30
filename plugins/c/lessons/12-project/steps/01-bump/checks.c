#include "main.c"
#include "lab.h"
#include <stdint.h>

CHECK("arena_init takes one block; allocations come out of it, side by side") {
  Arena a;
  EXPECT(arena_init(&a, 256), "arena_init(&a, 256) must return true.");
  int before = lab_alloc_count();
  unsigned char *p = arena_alloc(&a, 10);
  unsigned char *q = arena_alloc(&a, 20);
  int made = lab_alloc_count() - before;
  EXPECT_NOT_NULL(p);
  EXPECT_NOT_NULL(q);
  EXPECT_PTR(p, a.base, "The first allocation starts at the base of the block");
  EXPECT_PTR(q, a.base + 10, "The second allocation starts right after the first");
  EXPECT_UINT(a.used, 30);
  EXPECT_INT(made, 0, "malloc calls made by arena_alloc: an arena allocates from its own block");
  memset(p, 1, 10);
  memset(q, 2, 20);
  arena_destroy(&a);
}

CHECK("A full arena returns NULL and changes nothing") {
  Arena a;
  arena_init(&a, 64);
  EXPECT_NOT_NULL(arena_alloc(&a, 60));
  EXPECT_NULL(arena_alloc(&a, 5), "5 bytes do not fit when 4 are left");
  EXPECT_UINT(a.used, 60, "a.used must not change when arena_alloc returns NULL");
  EXPECT_NOT_NULL(arena_alloc(&a, 4), "4 bytes fit exactly");
  EXPECT_UINT(a.used, 64);
  EXPECT_NULL(arena_alloc(&a, 1), "Nothing fits in a full arena");
  arena_destroy(&a);
}

CHECK("A huge size can't fool the capacity check") {
  Arena a;
  arena_init(&a, 64);
  arena_alloc(&a, 16);
  void *p = arena_alloc(&a, SIZE_MAX - 8);
  size_t used = a.used;
  arena_destroy(&a);
  EXPECT_NULL(p, "arena_alloc(&a, SIZE_MAX - 8) must return NULL. With 16 bytes in use, used + size wraps around to a small number: compare size with the room that is left instead");
  EXPECT_UINT(used, 16, "a.used must not change when arena_alloc returns NULL");
}

CHECK("arena_reset makes the whole block free again") {
  Arena a;
  arena_init(&a, 32);
  unsigned char *first = arena_alloc(&a, 32);
  EXPECT_NULL(arena_alloc(&a, 1));
  arena_reset(&a);
  EXPECT_UINT(a.used, 0, "a.used after arena_reset");
  unsigned char *again = arena_alloc(&a, 32);
  EXPECT_PTR(again, first, "After a reset the same memory is handed out again");
  arena_destroy(&a);
}

CHECK("arena_destroy frees the block and zeroes the struct") {
  Arena a;
  arena_init(&a, 128);
  arena_alloc(&a, 100);
  arena_destroy(&a);
  EXPECT_NULL(a.base, "a.base after arena_destroy");
  EXPECT_UINT(a.cap, 0);
  EXPECT_UINT(a.used, 0);
  EXPECT_ALL_FREED();
}
