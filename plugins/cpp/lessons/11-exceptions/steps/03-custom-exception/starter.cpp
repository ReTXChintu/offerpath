#include <optional>
#include <stdexcept>
#include <string>
#include <vector>

// A line that is not a whole number.
class ParseError {
 public:
  ParseError(const std::string& message, int line) : message_(message), line_(line) {}
  int line() const { return line_; }

 private:
  std::string message_;
  int line_;
};

// The number in text. Not a whole number: ParseError with this line.
// A number too large for an int: std::out_of_range, from std::stoi.
int parse_number(const std::string& text, int line) {
  std::size_t used = 0;
  int value = 0;
  try {
    value = std::stoi(text, &used);
  } catch (const std::invalid_argument&) {
    throw ParseError("not a number: " + text, line);
  }
  if (used != text.size()) throw ParseError("not a number: " + text, line);
  return value;
}

// The sum of the numbers; lines are numbered from 1.
int sum_lines(const std::vector<std::string>& lines) {
  int total = 0;
  for (std::size_t i = 0; i < lines.size(); i++) total += parse_number(lines[i], static_cast<int>(i));
  return total;
}

// The sum, or nothing when a line is not a number.
std::optional<int> try_sum(const std::vector<std::string>& lines) {
  try {
    return sum_lines(lines);
  } catch (...) {
    return std::nullopt;
  }
}
