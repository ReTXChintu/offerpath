#include "main.cpp"
#include "lab.h"

// what() of an exception, when its type has one.
template <class E>
std::string message_of(const E& e) {
  if constexpr (requires { e.what(); }) return e.what();
  else return "(no what())";
}

CHECK("ParseError is a std::runtime_error with a message and a line") {
  EXPECT((std::is_base_of_v<std::runtime_error, ParseError>),
         "ParseError must derive from std::runtime_error, so that code that catches std::exception sees it and can print what().");
  ParseError e("not a number: x", 4);
  EXPECT_EQ(e.line(), 4);
  EXPECT_EQ(message_of(e), std::string("not a number: x"), "what() of a ParseError made with that message");
}

CHECK("parse_number returns whole numbers") {
  EXPECT_EQ(parse_number("42", 1), 42);
  EXPECT_EQ(parse_number("-7", 1), -7);
}

CHECK("parse_number throws a ParseError with the line") {
  int line = 0;
  try {
    parse_number("12abc", 9);
  } catch (const ParseError& e) {
    line = e.line();
  }
  EXPECT_EQ(line, 9, "the line of the ParseError thrown by parse_number(\"12abc\", 9)");
  EXPECT_THROWS(parse_number("abc", 1), ParseError);
  EXPECT_THROWS(parse_number("", 1), ParseError);
}

CHECK("sum_lines adds the lines, and reports the right line number") {
  EXPECT_EQ(sum_lines({"1", "20", "300"}), 321);
  EXPECT_EQ(sum_lines({}), 0);
  int line = 0;
  try {
    sum_lines({"1", "2", "three", "4"});
  } catch (const ParseError& e) {
    line = e.line();
  }
  EXPECT_EQ(line, 3, "the line of the ParseError for {\"1\", \"2\", \"three\", \"4\"}: lines are numbered from 1");
}

CHECK("try_sum gives the sum, or nothing for a line that is not a number") {
  EXPECT_EQ(try_sum({"5", "6"}), std::optional<int>(11));
  EXPECT_EQ(try_sum({"5", "six"}), std::optional<int>());
}

CHECK("try_sum handles only ParseError: other exceptions reach the caller") {
  EXPECT_THROWS(try_sum({"1", "99999999999999999999"}), std::out_of_range,
                "try_sum of a number too large for an int: that is not a ParseError, so try_sum must not swallow it");
}
