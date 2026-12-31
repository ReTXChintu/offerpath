#include <cstddef>
#include <cstring>
#include <string>
#include <vector>

class Document {
 public:
  Document(const std::string& title, const std::vector<int>& pages)
      : title_(new char[title.size() + 1]), pages_(new int[pages.size()]), count_(pages.size()) {
    std::strcpy(title_, title.c_str());
    for (std::size_t i = 0; i < count_; i++) pages_[i] = pages[i];
  }

  ~Document() {
    delete[] title_;
    delete[] pages_;
  }

  Document(const Document& other)
      : title_(new char[std::strlen(other.title_) + 1]),
        pages_(new int[other.count_]),
        count_(other.count_) {
    std::strcpy(title_, other.title_);
    for (std::size_t i = 0; i < count_; i++) pages_[i] = other.pages_[i];
  }

  Document& operator=(const Document& other) {
    if (this != &other) {
      delete[] title_;
      title_ = new char[std::strlen(other.title_) + 1];
      std::strcpy(title_, other.title_);
      pages_ = new int[other.count_];
      count_ = other.count_;
      for (std::size_t i = 0; i < count_; i++) pages_[i] = other.pages_[i];
    }
    return *this;
  }

  std::string title() const { return title_; }
  std::size_t page_count() const { return count_; }
  int page(std::size_t i) const { return pages_[i]; }

  void add_page(int number) {
    int* bigger = new int[count_ + 1];
    for (std::size_t i = 0; i < count_; i++) bigger[i] = pages_[i];
    bigger[count_] = number;
    delete[] pages_;
    pages_ = bigger;
    count_++;
  }

 private:
  char* title_;
  int* pages_;
  std::size_t count_;
};
