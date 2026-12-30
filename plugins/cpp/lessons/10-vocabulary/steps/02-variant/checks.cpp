#include "main.cpp"
#include "lab.h"

CHECK("kind_of names the type the value holds") {
  EXPECT_EQ(kind_of(Value(7)), std::string("int"));
  EXPECT_EQ(kind_of(Value(2.5)), std::string("double"), "kind_of a Value that holds 2.5");
  EXPECT_EQ(kind_of(Value(std::string("hi"))), std::string("text"), "kind_of a Value that holds a string");
}

CHECK("as_number reads an int or a double") {
  EXPECT_EQ(as_number(Value(7)), 7.0);
  EXPECT_EQ(as_number(Value(2.5)), 2.5, "as_number of a Value that holds 2.5");
  EXPECT_EQ(as_number(Value(-0.25)), -0.25);
}

CHECK("as_number of text throws std::invalid_argument") {
  EXPECT_THROWS(as_number(Value(std::string("seven"))), std::invalid_argument, "as_number of a Value that holds text");
}

CHECK("count_text counts the strings") {
  std::vector<Value> values{1, std::string("a"), 2.5, std::string("b"), 3, 4.0, std::string("c")};
  EXPECT_EQ(count_text(values), 3, "count_text of {1, \"a\", 2.5, \"b\", 3, 4.0, \"c\"}");
  EXPECT_EQ(count_text({Value(1), Value(2.0)}), 0);
  EXPECT_EQ(count_text({}), 0);
}
