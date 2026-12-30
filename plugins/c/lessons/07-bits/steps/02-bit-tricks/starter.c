#include <stdbool.h>
#include <stdint.h>

int count_bits(uint32_t x) {
  int count = 0;
  for (int i = 0; i <= 32; i++) {
    if (x & (1u << i)) count++;
  }
  return count;
}

bool is_power_of_two(uint32_t x) {
  return (x & (x - 1)) == 0;
}

uint32_t swap_bytes(uint32_t x) {
  return (x >> 24) | (x << 24);
}
