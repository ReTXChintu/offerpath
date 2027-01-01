import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import lab.*;

class Checks {
    @Check("sum takes a list of Integer, of Double and of Number")
    void sum() {
        List<Integer> ints = List.of(1, 2, 3);
        List<Double> doubles = List.of(1.5, 2.5);
        List<Number> mixed = List.of(1, 2.5);
        Expect.close(6, Lists.sum(ints), "sum of [1, 2, 3]");
        Expect.close(4, Lists.sum(doubles), "sum of [1.5, 2.5]");
        Expect.close(3.5, Lists.sum(mixed), "sum of [1, 2.5]");
    }

    @Check("addDefaults fills a list of Integer, of Number and of Object")
    void add() {
        List<Integer> ints = new ArrayList<>();
        List<Number> numbers = new ArrayList<>(List.of(1.5));
        List<Object> objects = new ArrayList<>(List.of("x"));
        Lists.addDefaults(ints);
        Lists.addDefaults(numbers);
        Lists.addDefaults(objects);
        Expect.equal(List.of(10, 20), ints, "a List<Integer> after addDefaults");
        Expect.equal(List.of(1.5, 10, 20), numbers, "a List<Number> after addDefaults");
        Expect.equal(List.of("x", 10, 20), objects, "a List<Object> after addDefaults");
    }

    @Check("max returns the type it was given")
    void max() {
        List<String> names = List.of("asha", "ravi", "meera");
        List<LocalDate> days = List.of(LocalDate.of(2026, 5, 1), LocalDate.of(2026, 12, 1));
        String last = Lists.max(names);
        LocalDate latest = Lists.max(days);
        int biggest = Lists.max(List.of(3, 9, 4));
        Expect.equal("ravi", last, "max of [asha, ravi, meera]");
        Expect.equal(LocalDate.of(2026, 12, 1), latest, "max of two dates");
        Expect.equal(9, biggest, "max of [3, 9, 4]");
    }
}
