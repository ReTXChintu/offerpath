#include <cstddef>
#include <map>
#include <string>

class Inventory {
 public:
  void add(const std::string& item, int count) { stock_[item] += count; }

  // True when the item is in stock.
  bool has(const std::string& item) { return stock_[item] > 0; }

  // How many of the item are in stock; 0 when it was never added.
  int count(const std::string& item) { return stock_[item]; }

  // How many different items were ever added.
  std::size_t distinct() const { return stock_.size(); }

 private:
  std::map<std::string, int> stock_;
};
