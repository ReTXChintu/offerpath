import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

class Skills {
    static List<String> unique(List<String> words) {
        return new ArrayList<>(new LinkedHashSet<>(words));
    }

    static Map<String, Integer> count(List<String> words) {
        Map<String, Integer> counts = new TreeMap<>();
        for (String word : words) counts.merge(word, 1, Integer::sum);
        return counts;
    }

    static List<String> lastThree(List<String> words) {
        List<String> newest = new ArrayList<>();
        for (int i = words.size() - 1; i >= 0 && newest.size() < 3; i--) {
            newest.add(words.get(i));
        }
        return newest;
    }
}
