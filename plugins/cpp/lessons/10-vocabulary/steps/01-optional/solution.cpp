#include <charconv>
#include <optional>
#include <string>
#include <string_view>

// The port number in text, when the whole text is a number from 1 to 65535.
std::optional<int> parse_port(std::string_view text) {
  int port = 0;
  const char* last = text.data() + text.size();
  auto [end, error] = std::from_chars(text.data(), last, port);
  if (error != std::errc() || end != last || text.empty()) return std::nullopt;
  if (port < 1 || port > 65535) return std::nullopt;
  return port;
}

// The port in text, or fallback when text is not a valid port.
int port_or_default(std::string_view text, int fallback) {
  return parse_port(text).value_or(fallback);
}
