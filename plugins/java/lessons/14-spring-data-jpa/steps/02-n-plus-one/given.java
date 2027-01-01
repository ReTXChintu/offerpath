package app;

import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.ManyToOne;
import java.util.HashSet;
import java.util.Set;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.data.jpa.repository.JpaRepository;

@SpringBootApplication
class App {}

@Entity
class Company {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String name;

    protected Company() {}

    Company(String name) {
        this.name = name;
    }

    public String getName() {
        return name;
    }
}

@Entity
class Job {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String title;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    private Company company;

    @ElementCollection
    private Set<String> skills = new HashSet<>();

    protected Job() {}

    Job(String title, Company company, Set<String> skills) {
        this.title = title;
        this.company = company;
        this.skills.addAll(skills);
    }

    public Long getId() {
        return id;
    }

    public String getTitle() {
        return title;
    }

    public Company getCompany() {
        return company;
    }

    public Set<String> getSkills() {
        return skills;
    }
}

interface CompanyRepository extends JpaRepository<Company, Long> {}
