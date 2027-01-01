import java.util.HashMap;
import java.util.Map;
import java.util.function.Function;

class CompanyCache {
    private final Map<Long, String> companies = new HashMap<>();
    private final Map<Long, Integer> visits = new HashMap<>();

    String get(long id, Function<Long, String> loader) {
        if (!companies.containsKey(id)) {
            companies.put(id, loader.apply(id));
        }
        return companies.get(id);
    }

    void count(long id) {
        visits.put(id, visits(id) + 1);
    }

    int visits(long id) {
        return visits.getOrDefault(id, 0);
    }
}
