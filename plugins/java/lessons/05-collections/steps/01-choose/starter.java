import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;

class Skills {
    static List<String> unique(List<String> words) {
        return new ArrayList<>(new HashSet<>(words));
    }

    static Map<String, Integer> count(List<String> words) {
        Map<String, Integer> counts = new HashMap<>();
        for (String word : words) counts.put(word, 1);
        return counts;
    }

    static List<String> lastThree(List<String> words) {
        return words;
    }
}
