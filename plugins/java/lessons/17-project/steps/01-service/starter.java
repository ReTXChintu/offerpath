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
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

// Given: a Clock bean, and the exceptions IllegalMove(from, to),
//        DuplicateApplication(company, title), ApplicationNotFound(id)

enum Status {
    SAVED, APPLIED, INTERVIEW, OFFER, REJECTED;

    boolean canMoveTo(Status next) {
        return true; // TODO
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

    protected JobApplication() {}

    JobApplication(String company, String title) {
        this.company = company;
        this.title = title;
    }

    public void moveTo(Status next, LocalDate today) {
        this.status = next; // TODO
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
}

interface JobApplicationRepository extends JpaRepository<JobApplication, Long> {
    // TODO: the duplicate question
}

@Service
class TrackerService {
    private final JobApplicationRepository applications;
    private final Clock clock;

    TrackerService(JobApplicationRepository applications, Clock clock) {
        this.applications = applications;
        this.clock = clock;
    }

    public JobApplication add(String company, String title) {
        return applications.save(new JobApplication(company, title)); // TODO
    }

    public JobApplication move(long id, Status next) {
        return applications.findById(id).orElseThrow(); // TODO
    }
}
