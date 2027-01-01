import java.util.List;
import java.util.Map;

record Job(String title, boolean closed) {}

class Cleanup {
    static int dropClosed(List<Job> jobs) {
        int removed = 0;
        for (Job job : jobs) {
            if (job.closed()) {
                jobs.remove(job);
                removed++;
            }
        }
        return removed;
    }

    static int dropEmpty(Map<String, List<Job>> byCompany) {
        int removed = 0;
        for (String company : byCompany.keySet()) {
            if (byCompany.get(company).isEmpty()) {
                byCompany.remove(company);
                removed++;
            }
        }
        return removed;
    }
}
