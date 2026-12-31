#include <stdbool.h>
#include <stddef.h>
#include <stdlib.h>

typedef struct {
  int *data;
  size_t len;
  size_t cap;
} IntList;

bool list_reserve(IntList *l, size_t cap) {
  if (cap <= l->cap) return true;
  int *bigger = realloc(l->data, cap * sizeof *bigger);
  if (!bigger) return false;
  l->data = bigger;
  l->cap = cap;
  return true;
}

bool list_push(IntList *l, int v) {
  if (l->len == l->cap) {
    if (!list_reserve(l, l->cap ? l->cap * 2 : 4)) return false;
  }
  l->data[l->len++] = v;
  return true;
}

void list_free(IntList *l) {
  free(l->data);
  l->data = NULL;
  l->len = l->cap = 0;
}
