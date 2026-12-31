#include <stdbool.h>
#include <stdint.h>
#include <string.h>

typedef struct {
  double price;
  int32_t quantity;
  int16_t venue;
  char side;       /* 'B' or 'S' */
  bool filled;
} Order;

bool order_same(const Order *a, const Order *b) {
  return a->price == b->price && a->quantity == b->quantity && a->venue == b->venue &&
         a->side == b->side && a->filled == b->filled;
}
