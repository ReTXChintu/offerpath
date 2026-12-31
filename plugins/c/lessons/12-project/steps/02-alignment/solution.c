#include <stdbool.h>
#include <stddef.h>
#include <stdlib.h>

typedef struct {
  unsigned char *base;
  size_t cap;
  size_t used;
} Arena;

#define ALIGN_UP(n, align) (((n) + (align) - 1) & ~((align) - 1))

bool arena_init(Arena *a, size_t cap) {
  a->base = malloc(cap);
  a->cap = a->base ? cap : 0;
  a->used = 0;
  return a->base != NULL;
}

/* size bytes at an address that is a multiple of align (a power of two, at most 16). */
void *arena_alloc_aligned(Arena *a, size_t size, size_t align) {
  size_t start = ALIGN_UP(a->used, align);
  if (start > a->cap || size > a->cap - start) return NULL;
  a->used = start + size;
  return a->base + start;
}

void *arena_alloc(Arena *a, size_t size) {
  return arena_alloc_aligned(a, size, 16);
}

void arena_reset(Arena *a) {
  a->used = 0;
}

void arena_destroy(Arena *a) {
  free(a->base);
  a->base = NULL;
  a->cap = a->used = 0;
}
