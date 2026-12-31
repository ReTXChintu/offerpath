package app;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import java.time.Clock;
import java.time.LocalDate;
import java.util.Set;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@SpringBootApplication
class App {
    @Bean
    Clock clock() {
        return Clock.systemUTC();
    }
}

class IllegalMove extends RuntimeException {
    IllegalMove(Status from, Status to) {
        super("An application can't move from " + from + " to " + to);
    }
}

class DuplicateApplication extends RuntimeException {
    DuplicateApplication(String company, String title) {
        super("There is already an application for " + title + " at " + company);
    }
}

class ApplicationNotFound extends RuntimeException {
    ApplicationNotFound(long id) {
        super("There is no application " + id);
    }
}

enum Status {
    SAVED, APPLIED, INTERVIEW, OFFER, REJECTED;

    boolean canMoveTo(Status next) {
        Set<Status> allowed = switch (this) {
            case SAVED -> Set.of(APPLIED);
            case APPLIED -> Set.of(INTERVIEW, REJECTED);
            case INTERVIEW -> Set.of(OFFER, REJECTED);
            case OFFER, REJECTED -> Set.of();
        };
        return allowed.contains(next);
    }
}

@Entity
class JobApplication {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String company;

    @Column(nullable = false)
    private String title;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Status status = Status.SAVED;

    private LocalDate appliedOn;

    private String internalNote = "only for us";

    protected JobApplication() {}

    JobApplication(String company, String title) {
        this.company = company;
        this.title = title;
    }

    public void moveTo(Status next, LocalDate today) {
        if (!status.canMoveTo(next)) throw new IllegalMove(status, next);
        status = next;
        if (next == Status.APPLIED) appliedOn = today;
    }

    public Long getId() {
        return id;
    }

    public String getCompany() {
        return company;
    }

    public String getTitle() {
        return title;
    }

    public Status getStatus() {
        return status;
    }

    public LocalDate getAppliedOn() {
        return appliedOn;
    }

    public String getInternalNote() {
        return internalNote;
    }
}

interface JobApplicationRepository extends JpaRepository<JobApplication, Long> {
    boolean existsByCompanyIgnoreCaseAndTitleIgnoreCaseAndStatusNot(String company, String title, Status status);

    Page<JobApplication> findByStatus(Status status, Pageable pageable);
}

@Service
class TrackerService {
    private final JobApplicationRepository applications;
    private final Clock clock;

    TrackerService(JobApplicationRepository applications, Clock clock) {
        this.applications = applications;
        this.clock = clock;
    }

    @Transactional
    public JobApplication add(String company, String title) {
        if (applications.existsByCompanyIgnoreCaseAndTitleIgnoreCaseAndStatusNot(company, title, Status.REJECTED)) {
            throw new DuplicateApplication(company, title);
        }
        return applications.save(new JobApplication(company, title));
    }

    @Transactional
    public JobApplication move(long id, Status next) {
        JobApplication application = applications.findById(id).orElseThrow(() -> new ApplicationNotFound(id));
        application.moveTo(next, LocalDate.now(clock));
        return application;
    }

    /** All of them when the status is null. */
    @Transactional(readOnly = true)
    public Page<JobApplication> page(Status status, Pageable pageable) {
        return status == null ? applications.findAll(pageable) : applications.findByStatus(status, pageable);
    }
}
