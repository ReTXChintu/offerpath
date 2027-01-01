import java.util.Map;
import java.util.Optional;

/** recruiter may be null. */
record Job(long id, Recruiter recruiter) {}

/** email may be null. */
record Recruiter(String name, String email) {}

class JobRepository {
    private final Map<Long, Job> jobs;

    JobRepository(Map<Long, Job> jobs) {
        this.jobs = jobs;
    }

    Optional<Job> findJob(long id) {
        return Optional.ofNullable(jobs.get(id));
    }
}
