import java.util.NoSuchElementException;
import java.util.Optional;
import java.util.function.Supplier;

// Given, in another file:
//   record Job(long id, Recruiter recruiter)          recruiter may be null
//   record Recruiter(String name, String email)       email may be null
//   class JobRepository { Optional<Job> findJob(long id) }

class Contacts {
    private final JobRepository repository;

    Contacts(JobRepository repository) {
        this.repository = repository;
    }

    String recruiterEmail(long jobId) {
        return repository.findJob(jobId).get().recruiter().email();
    }

    Recruiter recruiterOrThrow(long jobId) {
        return repository.findJob(jobId).get().recruiter();
    }

    static String cachedOrLoaded(Optional<String> cached, Supplier<String> loader) {
        return cached.orElse(loader.get());
    }
}
