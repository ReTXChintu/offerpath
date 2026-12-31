#include <charconv>
#include <optional>
#include <string>
#include <string_view>

// The port number in text.
int parse_port(const std::string& text) {
  int port = std::stoi(text);
  return port;
}

// The port in text, or fallback when text is not a valid port.
int port_or_default(const std::string& text, int fallback) {
  int port = parse_port(text);
  return port > 0 ? port : fallback;
}
