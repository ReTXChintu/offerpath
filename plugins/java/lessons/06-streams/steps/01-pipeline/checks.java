import java.util.ArrayList;
import java.util.List;
import lab.*;

class Checks {
    private static final List<Job> JOBS = List.of(
            new Job("QA", 900, true),
            new Job("Java Developer", 1500, true),
            new Job("Architect", 3000, false),
            new Job("Backend Developer", 1500, true),
            new Job("Team Lead", 2500, true),
            new Job("Intern", 200, true));

    @Check("Only open jobs with the wanted salary, best paid first")
    void filter() {
        Expect.equal(List.of("Team Lead"), Search.topTitles(JOBS, 2000, 10), "topTitles(jobs, 2000, 10)");
    }

    @Check("A salary equal to the minimum is enough; equal salaries by title")
    void ties() {
        Expect.equal(List.of("Team Lead", "Backend Developer", "Java Developer"), Search.topTitles(JOBS, 1500, 10), "topTitles(jobs, 1500, 10)");
    }

    @Check("At most `max` titles")
    void max() {
        Expect.equal(List.of("Team Lead", "Backend Developer"), Search.topTitles(JOBS, 0, 2), "topTitles(jobs, 0, 2)");
        Expect.equal(List.of(), Search.topTitles(JOBS, 0, 0), "topTitles(jobs, 0, 0)");
    }

    @Check("The list of jobs keeps its order")
    void untouched() {
        List<Job> mine = new ArrayList<>(JOBS);
        Search.topTitles(mine, 0, 10);
        Expect.equal(JOBS, mine, "the caller's list afterwards");
    }
}
