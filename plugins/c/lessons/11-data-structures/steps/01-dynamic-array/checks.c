#include "main.c"
#include "lab.h"

typedef struct {
  int id;
  double weight;
} Parcel;

/* Copies element i out (the pointer vec_at gives may be wrong, so it is not dereferenced as its type). */
static bool read_at(const Vec *v, size_t i, void *out, size_t size) {
  const void *p = vec_at(v, i);
  if (!p) return false;
  memcpy(out, p, size);
  return true;
}

CHECK("A vector of ints keeps what was pushed") {
  Vec v;
  vec_init(&v, sizeof(int));
  for (int i = 1; i <= 6; i++) {
    int value = i * 11;
    EXPECT(vec_push(&v, &value), "vec_push must return true when there is memory.");
  }
  EXPECT_UINT(v.len, 6);
  int a = 0, b = 0;
  bool ok = read_at(&v, 1, &a, sizeof a) && read_at(&v, 5, &b, sizeof b);
  vec_free(&v);
  EXPECT(ok, "vec_at(&v, 1) and vec_at(&v, 5) must not be NULL for a vector of 6.");
  EXPECT_INT(a, 22, "element 1 after pushing 11, 22, 33, 44, 55, 66");
  EXPECT_INT(b, 66, "element 5 after pushing 11, 22, 33, 44, 55, 66");
}

CHECK("The same code holds doubles") {
  Vec v;
  vec_init(&v, sizeof(double));
  double values[] = {1.5, -2.25, 1e9};
  for (int i = 0; i < 3; i++) vec_push(&v, &values[i]);
  double got = 0, mid = 0;
  bool ok = read_at(&v, 2, &got, sizeof got) && read_at(&v, 1, &mid, sizeof mid);
  vec_free(&v);
  EXPECT(ok, "vec_at must not be NULL for an index that is in range.");
  EXPECT_DBL(mid, -2.25, "element 1 of a vector of doubles");
  EXPECT_DBL(got, 1e9, "element 2 of a vector of doubles");
}

CHECK("And structs") {
  Vec v;
  vec_init(&v, sizeof(Parcel));
  for (int i = 0; i < 20; i++) {
    Parcel p = {.id = i, .weight = i * 0.5};
    vec_push(&v, &p);
  }
  Parcel p = {0};
  bool ok = read_at(&v, 17, &p, sizeof p);
  int id = p.id;
  double weight = p.weight;
  vec_free(&v);
  EXPECT(ok, "vec_at(&v, 17) must not be NULL for a vector of 20.");
  EXPECT_INT(id, 17, "the id of parcel 17");
  EXPECT_DBL(weight, 8.5, "the weight of parcel 17");
}

CHECK("vec_at refuses an index that is out of range") {
  Vec v;
  vec_init(&v, sizeof(int));
  int value = 5;
  EXPECT_NULL(vec_at(&v, 0), "vec_at on an empty vector");
  vec_push(&v, &value);
  EXPECT_NOT_NULL(vec_at(&v, 0));
  void *past = vec_at(&v, 1);
  vec_free(&v);
  EXPECT_NULL(past, "vec_at(&v, 1) when the vector has one element");
}

CHECK("vec_pop returns the elements last in, first out") {
  Vec v;
  vec_init(&v, sizeof(int));
  for (int i = 1; i <= 3; i++) vec_push(&v, &i);
  int a = 0, b = 0, c = 0, d = 99;
  bool ok = vec_pop(&v, &a) && vec_pop(&v, &b) && vec_pop(&v, &c);
  bool empty = vec_pop(&v, &d);
  size_t len = v.len;
  vec_free(&v);
  EXPECT(ok, "Three pops from a vector of three must return true.");
  EXPECT_INT(a, 3);
  EXPECT_INT(b, 2);
  EXPECT_INT(c, 1);
  EXPECT(!empty, "vec_pop on an empty vector must return false.");
  EXPECT_INT(d, 99, "*out must stay untouched when the vector is empty");
  EXPECT_UINT(len, 0);
}
