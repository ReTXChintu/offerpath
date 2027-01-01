package app;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.ManyToOne;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

// Given: enum Status { DRAFT, OPEN, CLOSED }
//        entity Company with getId(), getName()

@Entity
class Job {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String title;

    private Status status;

    private Company company;

    protected Job() {}

    Job(String title, Status status, Company company) {
        this.title = title;
        this.status = status;
        this.company = company;
    }

    public Long getId() {
        return id;
    }

    public String getTitle() {
        return title;
    }

    public Status getStatus() {
        return status;
    }

    public Company getCompany() {
        return company;
    }
}

interface JobRepository extends JpaRepository<Job, Long> {
    // TODO: findByStatusOrderByTitle, countByCompanyName, search
}
