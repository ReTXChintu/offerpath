import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import lab.*;

class Checks {
    private static final List<Job> JOBS = List.of(
            new Job("Zensar", "QA", 900),
            new Job("Infosys", "Java Developer", 1500),
            new Job("Zensar", "Backend Developer", 1800),
            new Job("Acme", "Intern", 200),
            new Job("Infosys", "Team Lead", 2500),
            new Job("Zensar", "Frontend Developer", 1800));

    @Check("countByCompany counts the jobs")
    void count() {
        Expect.equal(Map.of("Zensar", 3L, "Infosys", 2L, "Acme", 1L), Stats.countByCompany(JOBS), "countByCompany(jobs)");
    }

    @Check("countByCompany is sorted from A to Z")
    void sorted() {
        Expect.equal(List.of("Acme", "Infosys", "Zensar"), new ArrayList<>(Stats.countByCompany(JOBS).keySet()), "the companies in the order of the map");
    }

    @Check("titlesByCompany lists the titles in their order")
    void titles() {
        Expect.equal(
                Map.of("Zensar", List.of("QA", "Backend Developer", "Frontend Developer"), "Infosys", List.of("Java Developer", "Team Lead"), "Acme", List.of("Intern")),
                Stats.titlesByCompany(JOBS), "titlesByCompany(jobs)");
    }

    @Check("bestPaid keeps one job per company, the first with equal pay")
    void best() {
        var best = Stats.bestPaid(JOBS);
        Expect.equal(3, best.size(), "number of companies");
        Expect.equal("Team Lead", best.get("Infosys").title(), "the best paid job at Infosys");
        Expect.equal("Backend Developer", best.get("Zensar").title(), "the best paid job at Zensar (two have the same salary)");
    }

    @Check("No jobs give empty maps")
    void none() {
        Expect.equal(Map.of(), Stats.countByCompany(List.of()), "countByCompany of no jobs");
        Expect.equal(Map.of(), Stats.titlesByCompany(List.of()), "titlesByCompany of no jobs");
        Expect.equal(Map.of(), Stats.bestPaid(List.of()), "bestPaid of no jobs");
    }
}
