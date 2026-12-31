#include <stdbool.h>
#include <stddef.h>
#include <stdlib.h>

typedef struct {
  unsigned char *base;
  size_t cap;
  size_t used;
} Arena;

bool arena_init(Arena *a, size_t cap) {
  a->base = malloc(cap);
  a->cap = a->base ? cap : 0;
  a->used = 0;
  return a->base != NULL;
}

void *arena_alloc(Arena *a, size_t size) {
  if (size > a->cap - a->used) return NULL;
  void *p = a->base + a->used;
  a->used += size;
  return p;
}

void arena_reset(Arena *a) {
  a->used = 0;
}

void arena_destroy(Arena *a) {
  free(a->base);
  a->base = NULL;
  a->cap = a->used = 0;
}
