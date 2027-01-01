import lab.*;

class Checks {
    private static LruCache<String, Integer> filled() {
        LruCache<String, Integer> c = new LruCache<>(3);
        c.put("a", 1);
        c.put("b", 2);
        c.put("c", 3);
        return c;
    }

    @Check("It stores and finds values")
    void basics() {
        LruCache<String, Integer> c = filled();
        Expect.equal(1, c.get("a"), "get(\"a\")");
        Expect.equal(3, c.get("c"), "get(\"c\")");
        Expect.equal(null, c.get("z"), "get(\"z\"), which was never stored");
        Expect.equal(3, c.size(), "size()");
    }

    @Check("A fourth entry pushes the oldest one out")
    void evicts() {
        LruCache<String, Integer> c = filled();
        c.put("d", 4);
        Expect.equal(3, c.size(), "size() of a cache for 3 after 4 puts");
        Expect.equal(null, c.get("a"), "get(\"a\"), the oldest entry");
        Expect.equal(4, c.get("d"), "get(\"d\")");
    }

    @Check("A get counts as use")
    void getIsUse() {
        LruCache<String, Integer> c = filled();
        c.get("a");
        c.put("d", 4);
        Expect.equal(1, c.get("a"), "get(\"a\"), which was used just before the fourth put");
        Expect.equal(null, c.get("b"), "get(\"b\"), now the least recently used");
    }

    @Check("Replacing a value counts as use and pushes nothing out")
    void putIsUse() {
        LruCache<String, Integer> c = filled();
        c.put("a", 10);
        Expect.equal(3, c.size(), "size() after replacing a value");
        c.put("d", 4);
        Expect.equal(10, c.get("a"), "get(\"a\")");
        Expect.equal(null, c.get("b"), "get(\"b\")");
    }

    @Check("A capacity of 1, and 100,000 puts at once")
    void edges() {
        LruCache<Integer, Integer> one = new LruCache<>(1);
        one.put(1, 1);
        one.put(2, 2);
        Expect.equal(null, one.get(1), "get(1) from a cache for one entry after put(2, 2)");
        LruCache<Integer, Integer> big = new LruCache<>(20_000);
        for (int i = 0; i < 100_000; i++) {
            big.put(i, i);
            big.get(i - 10_000);
        }
        Expect.equal(20_000, big.size(), "size() of a cache for 20,000 after 100,000 puts");
    }
}
