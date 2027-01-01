package app;

import java.util.List;
import lab.*;

class Checks {
    private final Spring.App app = Spring.start(App.class);
    private final CandidateRepository candidates = app.bean(CandidateRepository.class);
    private final JobRepository jobs = app.bean(JobRepository.class);
    private final HiringService service = app.bean(HiringService.class);

    private long candidate(String name) {
        return candidates.save(new Candidate(name, jobs.save(new Job()).getId())).getId();
    }

    private void expect(long id, boolean hired, String who) {
        Candidate c = candidates.findById(id).orElseThrow();
        Expect.equal(hired, c.isHired(), who + " is hired (read from the database)");
        Expect.equal(!hired, jobs.findById(c.getJobId()).orElseThrow().isOpen(), "the job of " + who + " is still open");
    }

    @Check("Hiring works: candidate, job and letter")
    void works() {
        long asha = candidate("asha");
        Expect.equal(1, service.hireAll(List.of(asha)), "hireAll([asha])");
        expect(asha, true, "asha");
        Expect.that(app.bean(Letters.class).sent.contains("asha"), "asha got no letter.");
    }

    @Check("The letter fails: candidate and job are as before")
    void undone() {
        long bad = candidate("bad address");
        Expect.equal(0, service.hireAll(List.of(bad)), "hireAll with a candidate whose letter fails");
        expect(bad, false, "the candidate whose letter failed");
    }

    @Check("One failure doesn't undo the others")
    void others() {
        long ravi = candidate("ravi");
        long bad = candidate("bad address");
        long meera = candidate("meera");
        Expect.equal(2, service.hireAll(List.of(ravi, bad, meera)), "hireAll with one that fails between two others");
        expect(ravi, true, "ravi");
        expect(bad, false, "the candidate whose letter failed");
        expect(meera, true, "meera");
    }
}
