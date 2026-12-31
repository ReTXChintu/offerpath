#include "main.c"
#include "lab.h"

CHECK("set_bit sets one bit and keeps the others") {
  EXPECT_HEX(set_bit(0x0, 0), 0x1);
  EXPECT_HEX(set_bit(0x5, 1), 0x7, "set_bit(0b0101, 1)");
  EXPECT_HEX(set_bit(0x7, 1), 0x7, "Setting a bit that is already set changes nothing");
}

CHECK("clear_bit clears one bit and keeps the others") {
  EXPECT_HEX(clear_bit(0x7, 1), 0x5, "clear_bit(0b0111, 1)");
  EXPECT_HEX(clear_bit(0xFF, 0), 0xFE);
  EXPECT_HEX(clear_bit(0x5, 1), 0x5, "Clearing a bit that is already clear changes nothing");
}

CHECK("toggle_bit flips one bit") {
  EXPECT_HEX(toggle_bit(0x5, 0), 0x4);
  EXPECT_HEX(toggle_bit(0x4, 0), 0x5);
}

CHECK("test_bit reads one bit") {
  EXPECT(test_bit(0x5, 0), "Bit 0 of 0b0101 is set.");
  EXPECT(!test_bit(0x5, 1), "Bit 1 of 0b0101 is clear.");
  EXPECT(test_bit(0x5, 2), "Bit 2 of 0b0101 is set.");
}

CHECK("Bit 31, the top bit, works with no undefined behaviour") {
  EXPECT_HEX(set_bit(0x1, 31), 0x80000001u);
  EXPECT(test_bit(0x80000000u, 31), "Bit 31 of 0x80000000 is set.");
  EXPECT_HEX(clear_bit(0xFFFFFFFFu, 31), 0x7FFFFFFFu);
  EXPECT_HEX(toggle_bit(0x0, 31), 0x80000000u);
}
