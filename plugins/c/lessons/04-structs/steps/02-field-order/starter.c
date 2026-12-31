#include <stdbool.h>
#include <stdint.h>
#include <string.h>

typedef struct {
  char side;       /* 'B' or 'S' */
  double price;
  bool filled;
  int32_t quantity;
  int16_t venue;
} Order;

bool order_same(const Order *a, const Order *b) {
  return memcmp(a, b, sizeof(Order)) == 0;
}
