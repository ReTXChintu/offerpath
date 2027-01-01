import java.util.ArrayList;
import java.util.List;

// Given: interface Api { String load(int id) throws Exception; }     blocks for about 30 ms

class Loader {
    static List<String> loadAll(List<Integer> ids, Api api) throws Exception {
        List<String> results = new ArrayList<>();
        for (int id : ids) {
            results.add(api.load(id));
        }
        return results;
    }
}
