#include <string>
#include <string_view>

// The text without the spaces at its start and end.
std::string trim(const std::string& text) {
  std::size_t start = 0;
  while (start < text.size() && text[start] == ' ') start++;
  std::size_t end = text.size();
  while (end > start && text[end - 1] == ' ') end--;
  return text.substr(start, end - start);
}

// The first run of characters that are not spaces.
std::string first_word(const std::string& text) {
  std::string trimmed = trim(text);
  return trimmed.substr(0, trimmed.find(' '));
}
