import java.util.HashMap;
import java.util.Map;

class LruCache<K, V> {
    private final Map<K, V> map = new HashMap<>();

    LruCache(int capacity) {
        // TODO
    }

    V get(K key) {
        return map.get(key);
    }

    void put(K key, V value) {
        map.put(key, value);
    }

    int size() {
        return map.size();
    }
}
