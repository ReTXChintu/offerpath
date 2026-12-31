#include <cstddef>
#include <string>
#include <utility>
#include <vector>

class Document {
 public:
  Document(std::string title, std::vector<int> pages)
      : title_(std::move(title)), pages_(std::move(pages)) {}

  const std::string& title() const { return title_; }
  std::size_t page_count() const { return pages_.size(); }
  int page(std::size_t i) const { return pages_[i]; }
  void add_page(int number) { pages_.push_back(number); }

 private:
  std::string title_;
  std::vector<int> pages_;
};
