#include <stdbool.h>
#include <stdint.h>

int count_bits(uint32_t x) {
  int count = 0;
  while (x) {
    x &= x - 1;
    count++;
  }
  return count;
}

bool is_power_of_two(uint32_t x) {
  return x != 0 && (x & (x - 1)) == 0;
}

uint32_t swap_bytes(uint32_t x) {
  return ((x >> 24) & 0xFFu) | ((x >> 8) & 0xFF00u) | ((x << 8) & 0xFF0000u) | (x << 24);
}
