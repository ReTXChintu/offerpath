import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.function.Function;
import java.util.stream.Collectors;

record Job(String company, String title, int salary) {}

class Stats {
    static Map<String, Long> countByCompany(List<Job> jobs) {
        return jobs.stream()
                .collect(Collectors.groupingBy(Job::company, TreeMap::new, Collectors.counting()));
    }

    static Map<String, List<String>> titlesByCompany(List<Job> jobs) {
        return jobs.stream()
                .collect(Collectors.groupingBy(Job::company, Collectors.mapping(Job::title, Collectors.toList())));
    }

    static Map<String, Job> bestPaid(List<Job> jobs) {
        return jobs.stream()
                .collect(Collectors.toMap(Job::company, Function.identity(), (best, next) -> next.salary() > best.salary() ? next : best));
    }
}
