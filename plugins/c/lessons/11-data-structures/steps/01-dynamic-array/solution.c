#include <stdbool.h>
#include <stddef.h>
#include <stdlib.h>
#include <string.h>

typedef struct {
  void *data;
  size_t len;
  size_t cap;
  size_t elem_size;
} Vec;

void vec_init(Vec *v, size_t elem_size) {
  v->data = NULL;
  v->len = v->cap = 0;
  v->elem_size = elem_size;
}

void vec_free(Vec *v) {
  free(v->data);
  v->data = NULL;
  v->len = v->cap = 0;
}

static bool vec_grow(Vec *v) {
  size_t cap = v->cap ? v->cap * 2 : 4;
  void *bigger = realloc(v->data, cap * v->elem_size);
  if (!bigger) return false;
  v->data = bigger;
  v->cap = cap;
  return true;
}

bool vec_push(Vec *v, const void *elem) {
  if (v->len == v->cap && !vec_grow(v)) return false;
  memcpy((char *)v->data + v->len * v->elem_size, elem, v->elem_size);
  v->len++;
  return true;
}

void *vec_at(const Vec *v, size_t i) {
  if (i >= v->len) return NULL;
  return (char *)v->data + i * v->elem_size;
}

bool vec_pop(Vec *v, void *out) {
  if (v->len == 0) return false;
  v->len--;
  memcpy(out, (char *)v->data + v->len * v->elem_size, v->elem_size);
  return true;
}
