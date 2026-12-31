#include <stddef.h>

typedef void (*Visit)(int value, void *ctx);

typedef struct {
  int limit;
  int count;
} Tally;

void for_each(const int *a, size_t n, Visit visit, void *ctx) {
  for (size_t i = 0; i < n; i++) visit(a[i], ctx);
}

void count_above(int value, void *ctx) {
  Tally *tally = ctx;
  if (value > tally->limit) tally->count++;
}

int count_over(const int *a, size_t n, int limit) {
  Tally tally = {limit, 0};
  for_each(a, n, count_above, &tally);
  return tally.count;
}
