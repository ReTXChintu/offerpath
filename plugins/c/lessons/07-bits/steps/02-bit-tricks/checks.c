#include "main.c"
#include "lab.h"

CHECK("count_bits counts the ones") {
  EXPECT_INT(count_bits(0), 0);
  EXPECT_INT(count_bits(1), 1);
  EXPECT_INT(count_bits(0xF0), 4, "count_bits(0xF0)");
  EXPECT_INT(count_bits(0x80000001u), 2, "count_bits(0x80000001)");
  EXPECT_INT(count_bits(0xFFFFFFFFu), 32, "count_bits(0xFFFFFFFF)");
}

CHECK("is_power_of_two is true for exactly one set bit") {
  EXPECT(is_power_of_two(1), "1 is 2 to the power 0.");
  EXPECT(is_power_of_two(2), "2 is a power of two.");
  EXPECT(is_power_of_two(1024), "1024 is a power of two.");
  EXPECT(is_power_of_two(0x80000000u), "2 to the power 31 is a power of two.");
}

CHECK("is_power_of_two is false for 0 and for mixed bits") {
  EXPECT(!is_power_of_two(0), "0 is not a power of two: it has no set bit.");
  EXPECT(!is_power_of_two(3), "3 is not a power of two.");
  EXPECT(!is_power_of_two(1000), "1000 is not a power of two.");
  EXPECT(!is_power_of_two(0xFFFFFFFFu), "0xFFFFFFFF is not a power of two.");
}

CHECK("swap_bytes reverses the four bytes") {
  EXPECT_HEX(swap_bytes(0x11223344u), 0x44332211u);
  EXPECT_HEX(swap_bytes(0x000000FFu), 0xFF000000u);
  EXPECT_HEX(swap_bytes(0xA1B2C3D4u), 0xD4C3B2A1u);
  EXPECT_HEX(swap_bytes(swap_bytes(0xDEADBEEFu)), 0xDEADBEEFu, "Swapping twice gives the value back");
}
