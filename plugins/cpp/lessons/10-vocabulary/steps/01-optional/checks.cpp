#include "main.cpp"
#include "lab.h"

CHECK("parse_port returns a std::optional<int>") {
  EXPECT((std::is_same_v<decltype(parse_port("80")), std::optional<int>>),
         "parse_port must return std::optional<int>: a port, or nothing.");
}

CHECK("Valid ports are returned") {
  EXPECT_EQ(parse_port("80"), std::optional<int>(80));
  EXPECT_EQ(parse_port("8080"), std::optional<int>(8080));
  EXPECT_EQ(parse_port("1"), std::optional<int>(1));
  EXPECT_EQ(parse_port("65535"), std::optional<int>(65535));
}

CHECK("Text that is not a number gives nothing, and does not throw") {
  EXPECT_EQ(parse_port("abc"), std::optional<int>(), "parse_port(\"abc\")");
  EXPECT_EQ(parse_port(""), std::optional<int>(), "parse_port(\"\")");
  EXPECT_EQ(parse_port("http"), std::optional<int>(), "parse_port(\"http\")");
}

CHECK("The whole text must be the number") {
  EXPECT_EQ(parse_port("80abc"), std::optional<int>(), "parse_port(\"80abc\"): there is text after the number");
  EXPECT_EQ(parse_port(" 80"), std::optional<int>(), "parse_port(\" 80\"): a leading space is not part of a port");
  EXPECT_EQ(parse_port("80 "), std::optional<int>(), "parse_port(\"80 \")");
  EXPECT_EQ(parse_port("+80"), std::optional<int>(), "parse_port(\"+80\")");
  EXPECT_EQ(parse_port("8.5"), std::optional<int>(), "parse_port(\"8.5\")");
}

CHECK("Numbers outside 1 to 65535 give nothing") {
  EXPECT_EQ(parse_port("0"), std::optional<int>(), "parse_port(\"0\")");
  EXPECT_EQ(parse_port("65536"), std::optional<int>(), "parse_port(\"65536\")");
  EXPECT_EQ(parse_port("-5"), std::optional<int>(), "parse_port(\"-5\")");
  EXPECT_EQ(parse_port("99999999999999999999"), std::optional<int>(), "parse_port of a number too large for an int");
}

CHECK("port_or_default falls back for bad text") {
  EXPECT_EQ(port_or_default("3000", 8080), 3000);
  EXPECT_EQ(port_or_default("three thousand", 8080), 8080);
  EXPECT_EQ(port_or_default("", 8080), 8080);
  EXPECT_EQ(port_or_default("70000", 8080), 8080);
}
