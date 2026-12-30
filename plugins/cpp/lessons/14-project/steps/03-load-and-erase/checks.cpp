#include "main.cpp"
#include "lab.h"

#include <memory>
#include <string>

// A value that owns something and counts how many are alive.
struct Session {
  explicit Session(std::string user) : user(std::move(user)) { alive++; }
  ~Session() { alive--; }
  Session(const Session&) = delete;
  Session& operator=(const Session&) = delete;
  std::string user;
  static inline int alive = 0;
};

CHECK("get_or_load loads on a miss and stores the result") {
  LruCache<int, std::string> cache(4);
  int loads = 0;
  auto load = [&](int id) {
    loads++;
    return "user-" + std::to_string(id) + " with a name long enough for the heap";
  };
  std::string& first = cache.get_or_load(7, load);
  EXPECT_EQ(first, std::string("user-7 with a name long enough for the heap"));
  EXPECT_EQ(loads, 1);
  EXPECT(cache.contains(7), "After a miss, get_or_load must store what it loaded.");
  EXPECT(cache.get(7) == &first, "get_or_load must return a reference to the value inside the cache, not to a local copy.");
}

CHECK("get_or_load does not load again while the entry is cached") {
  LruCache<int, std::string> cache(4);
  int loads = 0;
  auto load = [&](int id) {
    loads++;
    return std::to_string(id * 10);
  };
  cache.get_or_load(1, load);
  cache.get_or_load(1, load);
  std::string& again = cache.get_or_load(1, load);
  EXPECT_EQ(again, std::string("10"));
  EXPECT_EQ(loads, 1, "calls of the loader for three get_or_load calls with the same key");
}

CHECK("An evicted entry is loaded again, and a hit refreshes the entry") {
  LruCache<int, int> cache(2);
  int loads = 0;
  auto load = [&](int id) {
    loads++;
    return id * id;
  };
  cache.get_or_load(1, load);
  cache.get_or_load(2, load);
  cache.get_or_load(1, load);                 // a hit: 1 is now the most recently used
  cache.get_or_load(3, load);                 // evicts 2
  EXPECT_EQ(cache.keys(), std::vector<int>({3, 1}), "keys() after loading 1, 2, hitting 1, loading 3 in a cache of 2");
  EXPECT_EQ(cache.get_or_load(2, load), 4);   // a miss again
  EXPECT_EQ(loads, 4, "calls of the loader: 1, 2, 3 and 2 again after it was evicted");
}

CHECK("erase removes the entry from the list and from the map") {
  LruCache<std::string, int> cache(3);
  cache.put("a", 1);
  cache.put("b", 2);
  EXPECT(cache.erase("a"), "erase of a key that is there returns true.");
  EXPECT(!cache.erase("a"), "erase of a key that is gone returns false. If it is true, the map still has the key.");
  EXPECT(!cache.contains("a"), "contains(\"a\") after erase(\"a\")");
  EXPECT(cache.get("a") == nullptr, "get(\"a\") after erase(\"a\")");
  EXPECT_EQ(cache.size(), std::size_t{1});
  cache.put("a", 100);
  EXPECT_EQ(*cache.get("a"), 100, "the value of \"a\" after it was erased and put again");
  EXPECT_EQ(cache.keys(), std::vector<std::string>({"a", "b"}));
}

CHECK("Values that can't be copied: eviction and erase destroy them") {
  {
    LruCache<int, std::unique_ptr<Session>> cache(2);
    cache.put(1, std::make_unique<Session>("asha"));
    cache.put(2, std::make_unique<Session>("ravi"));
    EXPECT_EQ(Session::alive, 2);
    cache.put(3, std::make_unique<Session>("kiran"));
    EXPECT_EQ(Session::alive, 2, "sessions alive after a third was put into a cache of 2: the evicted one must be destroyed");
    EXPECT(cache.get(1) == nullptr, "Session 1 was the least recently used: evicted.");
    EXPECT_EQ((*cache.get(3))->user, std::string("kiran"));
    cache.erase(2);
    EXPECT_EQ(Session::alive, 1, "sessions alive after erase(2)");
    auto& loaded = cache.get_or_load(9, [](int) { return std::make_unique<Session>("zoya"); });
    EXPECT_EQ(loaded->user, std::string("zoya"));
    EXPECT_EQ(Session::alive, 2);
  }
  EXPECT_EQ(Session::alive, 0, "sessions alive after the cache was destroyed");
  EXPECT_ALL_FREED();
}
