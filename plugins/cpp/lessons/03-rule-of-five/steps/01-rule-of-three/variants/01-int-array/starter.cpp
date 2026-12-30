#include <algorithm>
#include <cstddef>

class Scores {
 public:
  explicit Scores(std::size_t count) : count_(count), values_(new int[count]()) {}
  ~Scores() { delete[] values_; }

  std::size_t count() const { return count_; }
  int& at(std::size_t i) { return values_[i]; }
  int at(std::size_t i) const { return values_[i]; }

 private:
  std::size_t count_;
  int* values_;
};
