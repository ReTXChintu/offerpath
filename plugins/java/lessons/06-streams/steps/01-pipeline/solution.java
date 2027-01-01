import java.util.Comparator;
import java.util.List;

record Job(String title, int salary, boolean open) {}

class Search {
    static List<String> topTitles(List<Job> jobs, int minSalary, int max) {
        return jobs.stream()
                .filter(Job::open)
                .filter(j -> j.salary() >= minSalary)
                .sorted(Comparator.comparingInt(Job::salary).reversed().thenComparing(Job::title))
                .limit(max)
                .map(Job::title)
                .toList();
    }
}
