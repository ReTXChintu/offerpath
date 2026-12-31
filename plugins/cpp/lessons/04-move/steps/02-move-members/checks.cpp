#include "main.cpp"
#include "lab.h"

#include <utility>
#include <vector>

CHECK("Buffer has a noexcept move constructor and move assignment") {
  EXPECT(std::is_nothrow_move_constructible_v<Buffer>,
         "Buffer needs a move constructor marked noexcept: Buffer(Buffer&& other) noexcept. Without one, a move falls back to the copy constructor.");
  EXPECT(std::is_nothrow_move_assignable_v<Buffer>,
         "Buffer needs a move assignment marked noexcept: Buffer& operator=(Buffer&& other) noexcept.");
}

CHECK("Moving takes over the block: no allocation, and the source is empty") {
  Buffer a(64);
  a.at(0) = 'm';
  int before = lab_alloc_count();
  Buffer b = std::move(a);
  int made = lab_alloc_count() - before;
  EXPECT_EQ(made, 0, "allocations made by Buffer b = std::move(a)");
  EXPECT_EQ(b.size(), std::size_t{64});
  EXPECT_EQ(b.at(0), 'm');
  EXPECT_EQ(a.size(), std::size_t{0}, "a.size() after it was moved from");
}

CHECK("Move assignment frees the target's old block and takes the source's") {
  int live = lab_live_blocks();
  {
    Buffer a(32);
    a.at(31) = 'z';
    Buffer b(500);
    int before = lab_alloc_count();
    b = std::move(a);
    int made = lab_alloc_count() - before;
    EXPECT_EQ(made, 0, "allocations made by b = std::move(a)");
    EXPECT_EQ(b.size(), std::size_t{32});
    EXPECT_EQ(b.at(31), 'z');
    EXPECT_EQ(a.size(), std::size_t{0}, "a.size() after it was moved from");
    EXPECT_EQ(lab_live_blocks() - live, 1, "blocks alive after b = std::move(a): b's old 500-byte block must be deleted, and a must own nothing");
  }
  EXPECT_ALL_FREED();
}

CHECK("A moved-from buffer can be assigned to and used again") {
  Buffer a(8);
  Buffer b = std::move(a);
  a = Buffer(4);
  a.at(3) = 'k';
  EXPECT_EQ(a.size(), std::size_t{4});
  EXPECT_EQ(a.at(3), 'k');
  EXPECT_EQ(b.size(), std::size_t{8});
}

CHECK("A vector of buffers moves them when it grows") {
  std::vector<Buffer> buffers;
  int before = lab_alloc_count();
  for (int i = 0; i < 100; i++) buffers.push_back(Buffer(16));
  int made = lab_alloc_count() - before;
  EXPECT_EQ(buffers.size(), std::size_t{100});
  EXPECT(made <= 115, "100 buffers pushed into a vector must cost about 100 allocations for the buffers plus a few for the vector. Many more means the vector copied the buffers each time it grew: the move constructor is missing, or not noexcept.");
}
