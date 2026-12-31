#include "main.cpp"
#include "lab.h"

static const char* const LONG_TITLE = "The annual report for the financial year, second draft";

CHECK("A document keeps its title and its pages") {
  Document d(LONG_TITLE, {1, 2, 3});
  EXPECT_EQ(std::string(d.title()), std::string(LONG_TITLE));
  EXPECT_EQ(d.page_count(), std::size_t{3});
  EXPECT_EQ(d.page(2), 3);
  d.add_page(10);
  EXPECT_EQ(d.page_count(), std::size_t{4});
  EXPECT_EQ(d.page(3), 10);
}

CHECK("A copy is independent") {
  Document a(LONG_TITLE, {1, 2});
  Document b = a;
  b.add_page(3);
  EXPECT_EQ(a.page_count(), std::size_t{2}, "a.page_count() after adding a page to the copy");
  EXPECT_EQ(b.page_count(), std::size_t{3});
  EXPECT_EQ(std::string(b.title()), std::string(LONG_TITLE));
}

CHECK("Assignment replaces the content and leaks nothing") {
  {
    Document a(LONG_TITLE, {7, 8, 9});
    Document b("Another title that is also too long for the small buffer", {1});
    b = a;
    b = b;
    EXPECT_EQ(b.page_count(), std::size_t{3});
    EXPECT_EQ(b.page(0), 7);
    EXPECT_EQ(std::string(b.title()), std::string(LONG_TITLE));
  }
  EXPECT_ALL_FREED("After both documents are destroyed nothing may be left allocated: the old pages of b must not leak in the assignment.");
}

CHECK("Moving a document steals its memory: no allocation") {
  EXPECT(std::is_nothrow_move_constructible_v<Document>,
         "Document must be movable without copying. A class with a hand-written destructor or copy functions gets no move constructor from the compiler: remove them.");
  Document a(LONG_TITLE, std::vector<int>(1000, 1));
  int before = lab_alloc_count();
  Document b = std::move(a);
  int made = lab_alloc_count() - before;
  EXPECT_EQ(b.page_count(), std::size_t{1000});
  EXPECT_EQ(made, 0, "allocations made by Document b = std::move(a): a move takes over the title's and the pages' memory");
}
