import java.util.List;
import java.util.Map;

record Job(String company, String title, int salary) {}

class Stats {
    static Map<String, Long> countByCompany(List<Job> jobs) {
        return Map.of();
    }

    static Map<String, List<String>> titlesByCompany(List<Job> jobs) {
        return Map.of();
    }

    static Map<String, Job> bestPaid(List<Job> jobs) {
        return Map.of();
    }
}
