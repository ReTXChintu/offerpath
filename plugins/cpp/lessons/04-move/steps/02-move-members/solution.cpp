#include <algorithm>
#include <cstddef>

class Buffer {
 public:
  explicit Buffer(std::size_t size) : size_(size), data_(new char[size]()) {}
  ~Buffer() { delete[] data_; }

  Buffer(const Buffer& other) : size_(other.size_), data_(new char[other.size_]) {
    std::copy(other.data_, other.data_ + size_, data_);
  }

  Buffer& operator=(const Buffer& other) {
    if (this != &other) {
      char* fresh = new char[other.size_];
      std::copy(other.data_, other.data_ + other.size_, fresh);
      delete[] data_;
      data_ = fresh;
      size_ = other.size_;
    }
    return *this;
  }

  Buffer(Buffer&& other) noexcept : size_(other.size_), data_(other.data_) {
    other.size_ = 0;
    other.data_ = nullptr;
  }

  Buffer& operator=(Buffer&& other) noexcept {
    if (this != &other) {
      delete[] data_;
      size_ = other.size_;
      data_ = other.data_;
      other.size_ = 0;
      other.data_ = nullptr;
    }
    return *this;
  }

  std::size_t size() const { return size_; }
  char& at(std::size_t i) { return data_[i]; }
  char at(std::size_t i) const { return data_[i]; }

 private:
  std::size_t size_;
  char* data_;
};
