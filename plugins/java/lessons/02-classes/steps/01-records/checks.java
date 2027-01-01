import java.util.ArrayList;
import java.util.List;
import lab.*;

class Checks {
    @Check("A good job is stored, with its title stripped")
    void good() {
        JobPost j = new JobPost("  Java Developer ", 1200, List.of("Java", "Spring"));
        Expect.equal("Java Developer", j.title(), "title()");
        Expect.equal(1200, j.salary(), "salary()");
        Expect.equal(List.of("Java", "Spring"), j.skills(), "skills()");
        Expect.equal(0, new JobPost("Intern", 0, List.of()).salary(), "a salary of 0 is allowed; salary()");
    }

    @Check("No title, a blank title or a negative salary is refused")
    void bad() {
        Expect.throwsA(IllegalArgumentException.class, () -> new JobPost(null, 1, List.of()), "A job with a null title");
        Expect.throwsA(IllegalArgumentException.class, () -> new JobPost("   ", 1, List.of()), "A job with a blank title");
        Expect.throwsA(IllegalArgumentException.class, () -> new JobPost("Dev", -1, List.of()), "A job with a salary of -1");
    }

    @Check("The list that was passed in can change; the job doesn't")
    void copy() {
        List<String> mine = new ArrayList<>(List.of("Java"));
        JobPost j = new JobPost("Dev", 1, mine);
        mine.add("COBOL");
        Expect.equal(List.of("Java"), j.skills(), "skills() after the caller changed its own list");
    }

    @Check("The list that comes out can't be changed")
    void unmodifiable() {
        JobPost j = new JobPost("Dev", 1, new ArrayList<>(List.of("Java")));
        try {
            j.skills().add("COBOL");
        } catch (UnsupportedOperationException e) {
            return;
        }
        Expect.equal(List.of("Java"), j.skills(), "skills() after job.skills().add(\"COBOL\")");
    }

    @Check("withSalary returns a new job and keeps the old one")
    void with() {
        JobPost j = new JobPost("Dev", 1000, List.of("Java"));
        Expect.equal(new JobPost("Dev", 1500, List.of("Java")), j.withSalary(1500), "withSalary(1500)");
        Expect.equal(1000, j.salary(), "the old job's salary()");
        Expect.throwsA(IllegalArgumentException.class, () -> j.withSalary(-5), "withSalary(-5)");
    }
}
