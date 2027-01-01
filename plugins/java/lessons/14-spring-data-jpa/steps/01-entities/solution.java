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

    @Column(nullable = false, length = 200)
    private String title;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Status status;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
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
    List<Job> findByStatusOrderByTitle(Status status);

    long countByCompanyName(String name);

    @Query("select j from Job j where lower(j.title) like lower(concat('%', :word, '%')) order by j.title")
    List<Job> search(@Param("word") String word);
}
