package app;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import java.util.ArrayList;
import java.util.List;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Component;

@SpringBootApplication
class App {}

@Entity
class Job {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private boolean open = true;

    public Long getId() {
        return id;
    }

    public boolean isOpen() {
        return open;
    }

    public void close() {
        open = false;
    }
}

@Entity
class Candidate {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String name;
    private Long jobId;
    private boolean hired;

    protected Candidate() {}

    Candidate(String name, Long jobId) {
        this.name = name;
        this.jobId = jobId;
    }

    public Long getId() {
        return id;
    }

    public String getName() {
        return name;
    }

    public Long getJobId() {
        return jobId;
    }

    public boolean isHired() {
        return hired;
    }

    public void hire() {
        hired = true;
    }
}

interface JobRepository extends JpaRepository<Job, Long> {}

interface CandidateRepository extends JpaRepository<Candidate, Long> {}

/** A checked exception. */
class LetterException extends Exception {
    LetterException(String message) {
        super(message);
    }
}

@Component
class Letters {
    final List<String> sent = new ArrayList<>();

    /** Fails for a name that starts with "bad". */
    void send(String name) throws LetterException {
        if (name.startsWith("bad")) throw new LetterException("No address for " + name);
        sent.add(name);
    }
}
