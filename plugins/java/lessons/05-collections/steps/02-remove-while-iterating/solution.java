import java.util.List;
import java.util.Map;

record Job(String title, boolean closed) {}

class Cleanup {
    static int dropClosed(List<Job> jobs) {
        int before = jobs.size();
        jobs.removeIf(Job::closed);
        return before - jobs.size();
    }

    static int dropEmpty(Map<String, List<Job>> byCompany) {
        int before = byCompany.size();
        byCompany.values().removeIf(List::isEmpty);
        return before - byCompany.size();
    }
}
