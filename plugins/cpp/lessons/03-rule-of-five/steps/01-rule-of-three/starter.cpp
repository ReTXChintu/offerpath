#include <algorithm>
#include <cstddef>

class Buffer {
 public:
  explicit Buffer(std::size_t size) : size_(size), data_(new char[size]()) {}
  ~Buffer() { delete[] data_; }

  std::size_t size() const { return size_; }
  char& at(std::size_t i) { return data_[i]; }
  char at(std::size_t i) const { return data_[i]; }

 private:
  std::size_t size_;
  char* data_;
};
