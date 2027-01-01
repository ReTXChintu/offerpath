import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Optional;
import lab.*;

class Checks {
    private final Contacts contacts = new Contacts(new JobRepository(Map.of(
            1L, new Job(1, new Recruiter("Asha", "Asha@Example.com")),
            2L, new Job(2, null),
            3L, new Job(3, new Recruiter("Ravi", null)),
            4L, new Job(4, new Recruiter("Meera", "  ")))));

    @Check("The email in lower case")
    void email() {
        Expect.equal("asha@example.com", contacts.recruiterEmail(1), "recruiterEmail(1)");
    }

    @Check("\"unknown\" when a part is missing")
    void missing() {
        Expect.equal("unknown", contacts.recruiterEmail(9), "recruiterEmail(9): there is no such job");
        Expect.equal("unknown", contacts.recruiterEmail(2), "recruiterEmail(2): the job has no recruiter");
        Expect.equal("unknown", contacts.recruiterEmail(3), "recruiterEmail(3): the recruiter has no email");
        Expect.equal("unknown", contacts.recruiterEmail(4), "recruiterEmail(4): the email is blank");
    }

    @Check("recruiterOrThrow returns the recruiter or says which job has none")
    void orThrow() {
        Expect.equal("Asha", contacts.recruiterOrThrow(1).name(), "recruiterOrThrow(1).name()");
        for (long id : new long[] {2, 9}) {
            var e = Expect.throwsA(NoSuchElementException.class, () -> contacts.recruiterOrThrow(id), "recruiterOrThrow(" + id + ")");
            Expect.equal("No recruiter for job " + id, e.getMessage(), "the exception's message");
        }
    }

    @Check("The slow loader runs only when nothing is cached")
    void lazy() {
        int[] calls = new int[1];
        Expect.equal("loaded", Contacts.cachedOrLoaded(Optional.empty(), () -> {
            calls[0]++;
            return "loaded";
        }), "cachedOrLoaded with nothing cached");
        Expect.equal(1, calls[0], "calls of the loader with nothing cached");
        Expect.equal("cached", Contacts.cachedOrLoaded(Optional.of("cached"), () -> {
            calls[0]++;
            return "loaded";
        }), "cachedOrLoaded with a cached name");
        Expect.equal(1, calls[0], "calls of the loader in total, after a cached name was there");
    }
}
