import java.util.List;
import java.util.Map;

record Expense(String category, String shop, int amount) {}

class Report {
    static Map<String, Integer> totalByCategory(List<Expense> expenses) {
        return Map.of();
    }

    static Map<String, List<String>> shopsByCategory(List<Expense> expenses) {
        return Map.of();
    }

    static Map<String, Expense> biggest(List<Expense> expenses) {
        return Map.of();
    }
}
