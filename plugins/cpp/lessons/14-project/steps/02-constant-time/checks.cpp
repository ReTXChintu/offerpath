#include "main.cpp"
#include "lab.h"

#include <string>

// A key that counts how often two keys are compared.
struct CountedKey {
  int id = 0;
  static inline long compares = 0;
  bool operator==(const CountedKey& other) const {
    compares++;
    return id == other.id;
  }
};

template <>
struct std::hash<CountedKey> {
  std::size_t operator()(const CountedKey& key) const noexcept { return std::hash<int>()(key.id); }
};

using Keys = std::vector<std::string>;

CHECK("The cache still follows the three rules") {
  LruCache<std::string, int> cache(3);
  cache.put("a", 1);
  cache.put("b", 2);
  cache.put("c", 3);
  cache.get("a");
  cache.put("d", 4);
  EXPECT_EQ(cache.keys(), Keys({"d", "a", "c"}), "keys() after put a, b, c, get(\"a\"), put d into a cache of 3");
  EXPECT(!cache.contains("b"), "\"b\" was the least recently used: it must be evicted.");
  cache.put("c", 30);
  EXPECT_EQ(*cache.get("c"), 30);
  EXPECT_EQ(cache.size(), std::size_t{3});
  EXPECT(cache.get("b") == nullptr, "An evicted key must not be found any more: its entry in the map must go with its node.");
}

CHECK("get is O(1): no walk through the list") {
  const int n = 500;
  LruCache<CountedKey, int> cache(n);
  for (int i = 0; i < n; i++) cache.put(CountedKey{i}, i * 2);
  CountedKey::compares = 0;
  long wrong = 0;
  // Always the least recently used key: the one a walk from the front finds last.
  for (int i = 0; i < n; i++) {
    int* value = cache.get(CountedKey{i});
    if (!value || *value != i * 2) wrong++;
  }
  EXPECT_EQ(wrong, 0L, "lookups that gave a wrong value");
  EXPECT(CountedKey::compares <= 5 * n,
         "500 lookups in a cache of 500 entries compared keys far more than a few times each: get still walks the list. Look the key up in an unordered_map from key to list iterator.");
}

CHECK("put and contains are O(1) too") {
  const int n = 500;
  LruCache<CountedKey, int> cache(n);
  for (int i = 0; i < n; i++) cache.put(CountedKey{i}, i);
  CountedKey::compares = 0;
  for (int i = 0; i < n; i++) cache.put(CountedKey{i}, -i);         // updates
  for (int i = n; i < 2 * n; i++) cache.put(CountedKey{i}, i);      // inserts with eviction
  long hits = 0;
  for (int i = 0; i < 2 * n; i++) hits += cache.contains(CountedKey{i}) ? 1 : 0;
  EXPECT_EQ(hits, static_cast<long>(n), "keys still in the cache after 500 more were put: the newest 500");
  EXPECT_EQ(cache.size(), static_cast<std::size_t>(n));
  EXPECT(CountedKey::compares <= 12 * n,
         "1000 puts and 1000 contains calls compared keys far too often: put or contains still walks the list.");
}

CHECK("The list and the map stay in step through many evictions") {
  LruCache<int, std::string> cache(8);
  for (int i = 0; i < 1000; i++) {
    cache.put(i, std::to_string(i));
    if (i % 3 == 0) cache.get(i - 5);
  }
  EXPECT_EQ(cache.size(), std::size_t{8});
  int found = 0;
  for (int i = 0; i < 1000; i++) {
    if (std::string* v = cache.get(i)) found += (*v == std::to_string(i)) ? 1 : 100;
  }
  EXPECT_EQ(found, 8, "entries found by get after 1000 puts into a cache of 8 (each with its own value)");
}
