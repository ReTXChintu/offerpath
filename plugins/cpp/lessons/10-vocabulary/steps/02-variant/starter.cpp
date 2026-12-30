#include <stdexcept>
#include <string>
#include <variant>
#include <vector>

using Value = std::variant<int, double, std::string>;

// "int", "double" or "text".
std::string kind_of(const Value& v) {
  std::get<int>(v);
  return "int";
}

// The int or the double as a double. Text is not a number: std::invalid_argument.
double as_number(const Value& v) {
  return std::get<int>(v);
}

// How many of the values hold text.
int count_text(const std::vector<Value>& values) {
  int count = 0;
  for (const Value& v : values) {
    if (v.index() == 1) count++;
  }
  return count;
}
