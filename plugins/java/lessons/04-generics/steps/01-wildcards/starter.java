import java.util.List;

class Lists {
    static double sum(List<Number> numbers) {
        double total = 0;
        for (Number n : numbers) total += n.doubleValue();
        return total;
    }

    static void addDefaults(List<Integer> target) {
        target.add(10);
        target.add(20);
    }

    static Integer max(List<Integer> items) {
        Integer best = items.get(0);
        for (Integer item : items) {
            if (item.compareTo(best) > 0) best = item;
        }
        return best;
    }
}
