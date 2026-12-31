package app;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import lab.*;

class Checks {
    private final Spring.App app = Spring.start(App.class);
    private final JobListService service = app.bean(JobListService.class);
    private final CompanyRepository companies = app.bean(CompanyRepository.class);
    private final JobRepository jobs = app.bean(JobRepository.class);

    private void add(int from, int to) {
        for (int i = from; i < to; i++) {
            Company c = companies.save(new Company("Company " + i));
            Set<String> skills = i % 3 == 0 ? Set.of() : i % 3 == 1 ? Set.of("java") : Set.of("java", "sql", "kafka");
            jobs.save(new Job("Job %03d".formatted(i), c, skills));
        }
    }

    @Check("The rows are right, jobs without skills included")
    void rows() {
        add(0, 6);
        Expect.equal(
                List.of(
                        new JobRow("Job 000", "Company 0", 0), new JobRow("Job 001", "Company 1", 1), new JobRow("Job 002", "Company 2", 3),
                        new JobRow("Job 003", "Company 3", 0), new JobRow("Job 004", "Company 4", 1), new JobRow("Job 005", "Company 5", 3)),
                service.list(), "list() for 6 jobs");
    }

    @Check("30 jobs take at most 3 statements")
    void statements() throws Throwable {
        add(6, 30);
        List<JobRow> rows = new ArrayList<>();
        List<String> sent = Sql.during(() -> rows.addAll(service.list()));
        Expect.equal(30, rows.size(), "number of rows");
        if (sent.size() > 3)
            throw new CheckFailed("list() sent " + sent.size() + " statements for 30 jobs:" + Sql.list(sent), "at most 3", "" + sent.size());
    }

    @Check("The number doesn't grow with the jobs")
    void constant() throws Throwable {
        int before = Sql.during(service::list).size();
        add(30, 130);
        List<String> sent = Sql.during(service::list);
        if (sent.size() > before)
            throw new CheckFailed("30 jobs took " + before + " statements, 130 jobs take " + sent.size() + ":" + Sql.list(sent), "" + before, "" + sent.size());
    }
}
