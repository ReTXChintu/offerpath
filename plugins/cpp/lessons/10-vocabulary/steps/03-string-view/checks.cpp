#include "main.cpp"
#include "lab.h"

static const char* const LONG = "     a line of text that is much too long for the small string buffer     ";

// True when f(std::string_view) returns a std::string_view.
template <class F>
bool returns_view(F f) {
  if constexpr (std::is_invocable_v<F, std::string_view>)
    return std::is_same_v<std::invoke_result_t<F, std::string_view>, std::string_view>;
  else return false;
}

CHECK("trim removes the spaces at both ends") {
  EXPECT_EQ(std::string(trim("  hello  ")), std::string("hello"));
  EXPECT_EQ(std::string(trim("no spaces")), std::string("no spaces"));
  EXPECT_EQ(std::string(trim("   left")), std::string("left"));
  EXPECT_EQ(std::string(trim("right   ")), std::string("right"));
  EXPECT_EQ(std::string(trim("     ")), std::string(""), "trim of only spaces");
  EXPECT_EQ(std::string(trim("")), std::string(""), "trim of an empty text");
}

CHECK("first_word gives the first run of non-space characters") {
  EXPECT_EQ(std::string(first_word("ship it now")), std::string("ship"));
  EXPECT_EQ(std::string(first_word("   padded words  ")), std::string("padded"));
  EXPECT_EQ(std::string(first_word("single")), std::string("single"));
  EXPECT_EQ(std::string(first_word("   ")), std::string(""), "first_word of only spaces");
}

CHECK("Both take and return std::string_view") {
  EXPECT(returns_view([](auto text) -> decltype(trim(text)) { return trim(text); }),
         "trim must take a std::string_view and return a std::string_view.");
  EXPECT(returns_view([](auto text) -> decltype(first_word(text)) { return first_word(text); }),
         "first_word must take a std::string_view and return a std::string_view.");
}

CHECK("Neither allocates: the result is a view into the text that was passed") {
  int before = lab_alloc_count();
  auto trimmed = trim(LONG);
  auto word = first_word(LONG);
  int made = lab_alloc_count() - before;
  EXPECT_EQ(trimmed.size(), std::size_t{64});
  EXPECT_EQ(word.size(), std::size_t{1});
  EXPECT_EQ(made, 0, "allocations made by trim and first_word on a long literal. A const std::string& parameter builds a temporary string, and returning std::string builds another");
  EXPECT(static_cast<const void*>(trimmed.data()) == static_cast<const void*>(LONG + 5),
         "The trimmed view must point into the text that was passed in, at its first non-space character.");
}
