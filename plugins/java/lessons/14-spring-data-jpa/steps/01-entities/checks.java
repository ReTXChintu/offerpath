package app;

import jakarta.persistence.EntityManagerFactory;
import java.util.List;
import lab.*;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;

class Checks {
    private final Spring.App app = Spring.start(App.class);
    private final CompanyRepository companies = app.bean(CompanyRepository.class);
    private final JobRepository jobs = app.bean(JobRepository.class);
    private final JdbcTemplate sql = app.bean(JdbcTemplate.class);

    private static List<String> titles(List<Job> found) {
        return found.stream().map(Job::getTitle).toList();
    }

    private Company company(String name) {
        return companies.save(new Company(name));
    }

    @Check("The status is stored as text")
    void status() {
        Job j = jobs.save(new Job("Status check", Status.OPEN, company("Status Ltd")));
        Expect.equal("OPEN", String.valueOf(sql.queryForObject("select status from job where id = ?", Object.class, j.getId())), "the column status in the database");
    }

    @Check("The database refuses a job without a title, status or company, and a title of 201 characters")
    void required() {
        Company c = company("Strict Ltd");
        Expect.throwsA(DataIntegrityViolationException.class, () -> jobs.saveAndFlush(new Job(null, Status.OPEN, c)), "saving a job without a title");
        Expect.throwsA(DataIntegrityViolationException.class, () -> jobs.saveAndFlush(new Job("No status", null, c)), "saving a job without a status");
        Expect.throwsA(DataIntegrityViolationException.class, () -> jobs.saveAndFlush(new Job("No company", Status.OPEN, null)), "saving a job without a company");
        Expect.throwsA(DataIntegrityViolationException.class, () -> jobs.saveAndFlush(new Job("x".repeat(201), Status.OPEN, c)), "saving a title of 201 characters");
        jobs.saveAndFlush(new Job("x".repeat(200), Status.OPEN, c));
    }

    @Check("The company is loaded lazily")
    void lazy() {
        Job saved = jobs.save(new Job("Lazy check", Status.DRAFT, company("Lazy Ltd")));
        Job found = jobs.findById(saved.getId()).orElseThrow();
        boolean loaded = app.bean(EntityManagerFactory.class).getPersistenceUnitUtil().isLoaded(found, "company");
        Expect.that(!loaded, "The company was loaded together with the job, although nobody asked for it.");
    }

    @Check("findByStatusOrderByTitle")
    void byStatus() {
        Company c = company("Closed Ltd");
        jobs.save(new Job("Tester", Status.CLOSED, c));
        jobs.save(new Job("Architect", Status.CLOSED, c));
        Expect.equal(List.of("Architect", "Tester"), titles(jobs.findByStatusOrderByTitle(Status.CLOSED)), "titles of the closed jobs");
    }

    @Check("countByCompanyName")
    void count() {
        Company c = company("Counting Ltd");
        jobs.save(new Job("One", Status.DRAFT, c));
        jobs.save(new Job("Two", Status.DRAFT, c));
        Expect.equal(2L, jobs.countByCompanyName("Counting Ltd"), "jobs of Counting Ltd");
        Expect.equal(0L, jobs.countByCompanyName("Nobody"), "jobs of a company that isn't there");
    }

    @Check("search finds the word anywhere in the title, in any case")
    void search() {
        Company c = company("Search Ltd");
        jobs.save(new Job("Senior Kotlin Developer", Status.DRAFT, c));
        jobs.save(new Job("KOTLIN Architect", Status.DRAFT, c));
        jobs.save(new Job("Cook", Status.DRAFT, c));
        Expect.equal(List.of("KOTLIN Architect", "Senior Kotlin Developer"), titles(jobs.search("kotlin")), "search(\"kotlin\")");
        Expect.equal(List.of(), titles(jobs.search("' or 1=1 --")), "search with an attempt at SQL injection");
    }
}
