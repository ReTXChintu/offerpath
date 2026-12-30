#include <cstddef>
#include <stdexcept>
#include <utility>
#include <vector>

template <typename T>
class Stack {
 public:
  void push(T value) { items_.push_back(std::move(value)); }

  // Removes the top element and returns it.
  T pop() {
    if (items_.empty()) throw std::out_of_range("pop from an empty stack");
    T top = std::move(items_.back());
    items_.pop_back();
    return top;
  }

  const T& top() const {
    if (items_.empty()) throw std::out_of_range("top of an empty stack");
    return items_.back();
  }

  bool empty() const { return items_.empty(); }
  std::size_t size() const { return items_.size(); }

 private:
  std::vector<T> items_;
};
