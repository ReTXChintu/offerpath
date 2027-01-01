import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Function;

class CompanyCache {
    private final Map<Long, String> companies = new ConcurrentHashMap<>();
    private final Map<Long, Integer> visits = new ConcurrentHashMap<>();

    String get(long id, Function<Long, String> loader) {
        return companies.computeIfAbsent(id, loader);
    }

    void count(long id) {
        visits.merge(id, 1, Integer::sum);
    }

    int visits(long id) {
        return visits.getOrDefault(id, 0);
    }
}
