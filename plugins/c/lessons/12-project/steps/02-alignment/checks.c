#include "main.c"
#include "lab.h"
#include <stdint.h>

static int misaligned(const void *p, size_t align) { return (int)((uintptr_t)p % align); }

CHECK("An 8-aligned allocation after 3 bytes starts at a multiple of 8") {
  Arena a;
  arena_init(&a, 256);
  arena_alloc_aligned(&a, 3, 1);
  void *p = arena_alloc_aligned(&a, 8, 8);
  size_t used = a.used;
  ptrdiff_t offset = p ? (unsigned char *)p - a.base : -1;
  arena_destroy(&a);
  EXPECT_INT(offset, 8, "the offset of an 8-aligned allocation made after 3 bytes: rounded up from 3 to 8");
  EXPECT_UINT(used, 16, "a.used after 3 bytes, 5 bytes of padding and 8 bytes");
}

CHECK("Alignment 1 adds no padding; an aligned offset stays where it is") {
  Arena a;
  arena_init(&a, 256);
  unsigned char *p = arena_alloc_aligned(&a, 5, 1);
  unsigned char *q = arena_alloc_aligned(&a, 3, 1);
  unsigned char *r = arena_alloc_aligned(&a, 4, 4);
  ptrdiff_t second = q - p, third = r - p;
  arena_destroy(&a);
  EXPECT_INT(second, 5, "With alignment 1 the second allocation follows the first directly");
  EXPECT_INT(third, 8, "Offset 8 is already a multiple of 4: no padding");
}

CHECK("Every alignment from 1 to 16 is respected, and the values fit") {
  Arena a;
  arena_init(&a, 1024);
  int wrong = 0;
  for (size_t align = 1; align <= 16 && !wrong; align *= 2) {
    arena_alloc_aligned(&a, 1, 1); /* knock the offset off any alignment */
    void *p = arena_alloc_aligned(&a, 16, align);
    if (!p || misaligned(p, align)) wrong = (int)align;
  }
  double *d = arena_alloc_aligned(&a, sizeof(double), _Alignof(double));
  int64_t *n = arena_alloc_aligned(&a, sizeof(int64_t), _Alignof(int64_t));
  int ok = d && n && !misaligned(d, _Alignof(double)) && !misaligned(n, _Alignof(int64_t));
  if (ok) {
    *d = 2.5;
    *n = 1234567890123LL;
  }
  double dv = ok ? *d : 0;
  arena_destroy(&a);
  EXPECT_INT(wrong, 0, "the first alignment that was not respected (0 means all were)");
  EXPECT(ok, "A double and an int64_t allocated with their own alignment must be aligned.");
  EXPECT_DBL(dv, 2.5);
}

CHECK("arena_alloc returns memory aligned for any type (16)") {
  Arena a;
  arena_init(&a, 256);
  arena_alloc_aligned(&a, 1, 1);
  void *p = arena_alloc(&a, 24);
  int off = p ? misaligned(p, 16) : -1;
  arena_destroy(&a);
  EXPECT_INT(off, 0, "the address of arena_alloc's result modulo 16");
}

CHECK("The padding counts against the capacity") {
  Arena a;
  arena_init(&a, 16);
  arena_alloc_aligned(&a, 9, 1);
  void *p = arena_alloc_aligned(&a, 8, 8); /* would start at 16: no room */
  size_t used = a.used;
  void *q = arena_alloc_aligned(&a, 7, 1); /* 9 + 7 = 16: fits */
  arena_destroy(&a);
  EXPECT_NULL(p, "8 bytes aligned to 8 after 9 bytes need offsets 16 to 23, past a 16-byte arena");
  EXPECT_UINT(used, 9, "a.used must not change when the aligned allocation does not fit");
  EXPECT_NOT_NULL(q, "7 unaligned bytes still fit after the refused allocation");
}
