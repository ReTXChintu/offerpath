import java.time.Clock;
import java.time.LocalDate;
import java.util.NoSuchElementException;
import java.util.Optional;

/** lastReminder is null when nobody was reminded yet. */
record Job(long id, String title, String email, boolean closed, LocalDate lastReminder) {
    Job remindedOn(LocalDate day) {
        return new Job(id, title, email, closed, day);
    }
}

interface JobRepository {
    Optional<Job> find(long id);

    void save(Job job);
}

interface Mailer {
    void send(String to, String subject);
}

class ReminderService {
    private final JobRepository repository;
    private final Mailer mailer;
    private final Clock clock;

    ReminderService(JobRepository repository, Mailer mailer, Clock clock) {
        this.repository = repository;
        this.mailer = mailer;
        this.clock = clock;
    }

    /** Reminds the candidate of a job. True when a mail went out. */
    boolean remind(long jobId) {
        Job job = repository.find(jobId).orElseThrow(() -> new NoSuchElementException("No job " + jobId));
        LocalDate today = LocalDate.now(clock);
        if (job.closed()) return false;
        if (job.lastReminder() != null && today.isBefore(job.lastReminder().plusDays(3))) return false;
        mailer.send(job.email(), "Reminder: " + job.title());
        repository.save(job.remindedOn(today));
        return true;
    }
}
