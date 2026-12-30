#include <stdexcept>
#include <string>
#include <type_traits>
#include <variant>
#include <vector>

using Value = std::variant<int, double, std::string>;

// "int", "double" or "text".
std::string kind_of(const Value& v) {
  return std::visit(
      [](const auto& value) -> std::string {
        using T = std::decay_t<decltype(value)>;
        if constexpr (std::is_same_v<T, int>) return "int";
        else if constexpr (std::is_same_v<T, double>) return "double";
        else return "text";
      },
      v);
}

// The int or the double as a double. Text is not a number: std::invalid_argument.
double as_number(const Value& v) {
  if (const int* n = std::get_if<int>(&v)) return *n;
  if (const double* d = std::get_if<double>(&v)) return *d;
  throw std::invalid_argument("text is not a number");
}

// How many of the values hold text.
int count_text(const std::vector<Value>& values) {
  int count = 0;
  for (const Value& v : values) {
    if (std::holds_alternative<std::string>(v)) count++;
  }
  return count;
}
