import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.function.Function;
import java.util.stream.Collectors;

record Expense(String category, String shop, int amount) {}

class Report {
    static Map<String, Integer> totalByCategory(List<Expense> expenses) {
        return expenses.stream()
                .collect(Collectors.groupingBy(Expense::category, TreeMap::new, Collectors.summingInt(Expense::amount)));
    }

    static Map<String, List<String>> shopsByCategory(List<Expense> expenses) {
        return expenses.stream()
                .collect(Collectors.groupingBy(
                        Expense::category,
                        Collectors.collectingAndThen(
                                Collectors.mapping(Expense::shop, Collectors.toCollection(LinkedHashSet::new)), List::copyOf)));
    }

    static Map<String, Expense> biggest(List<Expense> expenses) {
        return expenses.stream()
                .collect(Collectors.toMap(Expense::category, Function.identity(), (a, b) -> b.amount() > a.amount() ? b : a));
    }
}
