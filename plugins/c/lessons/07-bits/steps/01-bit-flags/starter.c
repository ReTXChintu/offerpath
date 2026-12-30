#include <stdbool.h>
#include <stdint.h>

uint32_t set_bit(uint32_t x, unsigned n) {
  return x | (1 << n);
}

uint32_t clear_bit(uint32_t x, unsigned n) {
  return x & (1 << n);
}

uint32_t toggle_bit(uint32_t x, unsigned n) {
  return x ^ (1 << n);
}

bool test_bit(uint32_t x, unsigned n) {
  return (x & (1 << n)) != 0;
}
