import java.util.List;

record Job(String title, int salary, boolean open) {}

class Search {
    static List<String> topTitles(List<Job> jobs, int minSalary, int max) {
        return jobs.stream()
                .map(Job::title)
                .toList();
    }
}
