#include "main.cpp"
#include "lab.h"

CHECK("add, has and count") {
  Inventory inv;
  inv.add("apples", 3);
  inv.add("pears", 1);
  inv.add("apples", 2);
  EXPECT(inv.has("apples"), "apples were added: has(\"apples\") is true.");
  EXPECT_EQ(inv.count("apples"), 5);
  EXPECT_EQ(inv.count("pears"), 1);
  EXPECT_EQ(inv.distinct(), std::size_t{2});
}

CHECK("Asking about an item that was never added does not add it") {
  Inventory inv;
  inv.add("apples", 3);
  EXPECT(!inv.has("ghost"), "has(\"ghost\") is false for an item that was never added.");
  EXPECT_EQ(inv.count("unicorn"), 0);
  EXPECT_EQ(inv.distinct(), std::size_t{1},
            "distinct() after asking about two items that were never added. The square brackets insert a missing key: look it up with find");
}

CHECK("An item added with a count of 0 is not in stock") {
  Inventory inv;
  inv.add("empty box", 0);
  EXPECT(!inv.has("empty box"), "has is false when the count is 0.");
  EXPECT_EQ(inv.count("empty box"), 0);
  EXPECT_EQ(inv.distinct(), std::size_t{1});
}

CHECK("has and count are const") {
  EXPECT(COMPILES(const Inventory&, it.has("apples")),
         "has must be callable on a const Inventory: mark it const (it can be, once it no longer uses the square brackets).");
  EXPECT(COMPILES(const Inventory&, it.count("apples")),
         "count must be callable on a const Inventory: mark it const.");
}
