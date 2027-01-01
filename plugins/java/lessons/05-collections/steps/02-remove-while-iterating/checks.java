import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import lab.*;

class Checks {
    private static List<Job> jobs(String pattern) {
        List<Job> list = new ArrayList<>();
        for (int i = 0; i < pattern.length(); i++) list.add(new Job("job " + i, pattern.charAt(i) == 'x'));
        return list;
    }

    private static void drop(String pattern) {
        List<Job> list = jobs(pattern);
        List<Job> open = new ArrayList<>();
        for (Job j : list) if (!j.closed()) open.add(j);
        int closed = list.size() - open.size();
        int removed = Cleanup.dropClosed(list);
        Expect.equal(open, list, "jobs left from \"" + pattern + "\" (x is a closed one)");
        Expect.equal(closed, removed, "number removed from \"" + pattern + "\"");
    }

    @Check("One closed job at the start")
    void start() {
        drop("x...");
    }

    @Check("Two closed jobs beside each other, and at the end")
    void neighbours() {
        drop(".xx.");
        drop("..xx");
        drop("xxxx");
    }

    @Check("The second to last one: no exception, but was the last one looked at?")
    void quiet() {
        drop(".xx");
        drop("..x.");
    }

    @Check("Nothing closed, and an empty list")
    void nothing() {
        drop("...");
        drop("");
    }

    @Check("dropEmpty removes the companies without jobs")
    void map() {
        Map<String, List<Job>> m = new HashMap<>();
        for (int i = 0; i < 40; i++) m.put("company " + i, i % 4 == 0 ? List.of() : jobs("."));
        Expect.equal(10, Cleanup.dropEmpty(m), "number of companies removed out of 40");
        Expect.equal(30, m.size(), "companies left");
        Expect.that(m.values().stream().noneMatch(List::isEmpty), "A company without jobs is still there.");
    }
}
