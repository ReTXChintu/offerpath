#include <algorithm>
#include <cstddef>
#include <list>
#include <unordered_map>
#include <utility>
#include <vector>

template <typename K, typename V>
class LruCache {
 public:
  explicit LruCache(std::size_t capacity) : capacity_(capacity) {}

  // A pointer to the value, or nullptr. A hit makes the entry the most recently used.
  V* get(const K& key) {
    auto it = find(key);
    if (it == items_.end()) return nullptr;
    items_.splice(items_.begin(), items_, it);
    return &it->second;
  }

  // Inserts or replaces. The entry becomes the most recently used; a full cache
  // first evicts its least recently used entry.
  void put(K key, V value) {
    auto it = find(key);
    if (it != items_.end()) {
      it->second = std::move(value);
      items_.splice(items_.begin(), items_, it);
      return;
    }
    if (capacity_ == 0) return;
    if (items_.size() == capacity_) items_.pop_back();
    items_.emplace_front(std::move(key), std::move(value));
  }

  bool contains(const K& key) const {
    return std::any_of(items_.begin(), items_.end(), [&](const auto& e) { return e.first == key; });
  }

  std::size_t size() const { return items_.size(); }

  // The keys, from the most to the least recently used.
  std::vector<K> keys() const {
    std::vector<K> out;
    for (const auto& entry : items_) out.push_back(entry.first);
    return out;
  }

 private:
  using Items = std::list<std::pair<K, V>>;

  typename Items::iterator find(const K& key) {
    return std::find_if(items_.begin(), items_.end(), [&](const auto& e) { return e.first == key; });
  }

  std::size_t capacity_;
  Items items_;   // front: most recently used
};
