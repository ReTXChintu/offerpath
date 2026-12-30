#include "main.cpp"
#include "lab.h"

#include <string>

using Keys = std::vector<std::string>;

CHECK("put and get") {
  LruCache<std::string, int> cache(3);
  cache.put("a", 1);
  cache.put("b", 2);
  EXPECT(cache.get("a") != nullptr, "get(\"a\") must find the entry that was put.");
  EXPECT_EQ(*cache.get("a"), 1);
  EXPECT_EQ(*cache.get("b"), 2);
  EXPECT(cache.get("zzz") == nullptr, "get of a key that was never put is nullptr.");
  EXPECT_EQ(cache.size(), std::size_t{2});
}

CHECK("A new entry is the most recently used") {
  LruCache<std::string, int> cache(3);
  cache.put("a", 1);
  cache.put("b", 2);
  cache.put("c", 3);
  EXPECT_EQ(cache.keys(), Keys({"c", "b", "a"}), "keys() after put a, b, c: most recently used first");
}

CHECK("A full cache evicts the least recently used entry") {
  LruCache<std::string, int> cache(3);
  cache.put("a", 1);
  cache.put("b", 2);
  cache.put("c", 3);
  cache.put("d", 4);
  EXPECT_EQ(cache.size(), std::size_t{3});
  EXPECT(!cache.contains("a"), "\"a\" was used the longest ago: it must be the one evicted.");
  EXPECT_EQ(cache.keys(), Keys({"d", "c", "b"}), "keys() after put a, b, c, d into a cache of 3");
}

CHECK("A hit makes the entry the most recently used") {
  LruCache<std::string, int> cache(3);
  cache.put("a", 1);
  cache.put("b", 2);
  cache.put("c", 3);
  cache.get("a");
  EXPECT_EQ(cache.keys(), Keys({"a", "c", "b"}), "keys() after put a, b, c and then get(\"a\")");
  cache.put("d", 4);
  EXPECT(cache.contains("a"), "\"a\" was just used, so it must survive the next eviction.");
  EXPECT(!cache.contains("b"), "\"b\" is now the least recently used: it must be evicted.");
}

CHECK("Putting an existing key replaces the value and refreshes it") {
  LruCache<std::string, int> cache(3);
  cache.put("a", 1);
  cache.put("b", 2);
  cache.put("a", 10);
  EXPECT_EQ(cache.size(), std::size_t{2}, "size() after put a, b, a: the second put of \"a\" must not add an entry");
  EXPECT_EQ(*cache.get("a"), 10);
  EXPECT_EQ(cache.keys(), Keys({"a", "b"}));
}

CHECK("A capacity of 1, and of 0") {
  LruCache<int, int> one(1);
  one.put(1, 10);
  one.put(2, 20);
  EXPECT(one.get(1) == nullptr, "A cache of 1 keeps only the newest entry.");
  EXPECT_EQ(*one.get(2), 20);
  LruCache<int, int> none(0);
  none.put(1, 10);
  EXPECT_EQ(none.size(), std::size_t{0}, "size() of a cache with capacity 0 after a put");
}
