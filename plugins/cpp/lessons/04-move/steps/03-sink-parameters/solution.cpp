#include <cstddef>
#include <string>
#include <utility>
#include <vector>

class Inbox {
 public:
  explicit Inbox(std::size_t capacity) { messages_.reserve(capacity); }

  // Keeps the message.
  void add(std::string message) { messages_.push_back(std::move(message)); }

  // Returns the newest message and removes it. The inbox must not be empty.
  std::string take_last() {
    std::string last = std::move(messages_.back());
    messages_.pop_back();
    return last;
  }

  // Returns every message, oldest first, and leaves the inbox empty.
  std::vector<std::string> take_all() {
    std::vector<std::string> all = std::move(messages_);
    messages_.clear();
    return all;
  }

  std::size_t size() const { return messages_.size(); }

 private:
  std::vector<std::string> messages_;
};
