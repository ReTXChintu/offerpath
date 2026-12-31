#include <algorithm>
#include <cstddef>

class Scores {
 public:
  explicit Scores(std::size_t count) : count_(count), values_(new int[count]()) {}
  ~Scores() { delete[] values_; }

  Scores(const Scores& other) : count_(other.count_), values_(new int[other.count_]) {
    std::copy(other.values_, other.values_ + count_, values_);
  }

  Scores& operator=(const Scores& other) {
    if (this != &other) {
      int* fresh = new int[other.count_];
      std::copy(other.values_, other.values_ + other.count_, fresh);
      delete[] values_;
      values_ = fresh;
      count_ = other.count_;
    }
    return *this;
  }

  std::size_t count() const { return count_; }
  int& at(std::size_t i) { return values_[i]; }
  int at(std::size_t i) const { return values_[i]; }

 private:
  std::size_t count_;
  int* values_;
};
