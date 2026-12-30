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
    auto found = index_.find(key);
    if (found == index_.end()) return nullptr;
    items_.splice(items_.begin(), items_, found->second);
    return &found->second->second;
  }

  // Inserts or replaces. The entry becomes the most recently used; a full cache
  // first evicts its least recently used entry.
  void put(K key, V value) {
    auto found = index_.find(key);
    if (found != index_.end()) {
      found->second->second = std::move(value);
      items_.splice(items_.begin(), items_, found->second);
      return;
    }
    if (capacity_ == 0) return;
    if (items_.size() == capacity_) {
      index_.erase(items_.back().first);
      items_.pop_back();
    }
    items_.emplace_front(std::move(key), std::move(value));
    index_[items_.front().first] = items_.begin();
  }

  // The cached value; on a miss, load(key) is called once and its result is cached.
  // The capacity must be at least 1.
  template <typename Loader>
  V& get_or_load(const K& key, Loader load) {
    if (V* hit = get(key)) return *hit;
    put(key, load(key));
    return *get(key);
  }

  // Removes the entry; true when it was there.
  bool erase(const K& key) {
    auto found = index_.find(key);
    if (found == index_.end()) return false;
    items_.erase(found->second);
    index_.erase(found);
    return true;
  }

  bool contains(const K& key) const { return index_.find(key) != index_.end(); }

  std::size_t size() const { return items_.size(); }

  // The keys, from the most to the least recently used.
  std::vector<K> keys() const {
    std::vector<K> out;
    for (const auto& entry : items_) out.push_back(entry.first);
    return out;
  }

 private:
  using Items = std::list<std::pair<K, V>>;

  std::size_t capacity_;
  Items items_;   // front: most recently used
  std::unordered_map<K, typename Items::iterator> index_;
};
