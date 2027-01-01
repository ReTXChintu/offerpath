package app;

import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import lab.*;

class Checks {
    private static final LocalDate DAY = LocalDate.of(2026, 3, 10);

    private static TrackerService service() {
        return Spring.start(App.class).bean(TrackerService.class);
    }

    private static JobApplication stored(long id) {
        return Spring.start(App.class).bean(JobApplicationRepository.class).findById(id).orElseThrow();
    }

    @Check("The state machine allows exactly the five arrows of the drawing")
    void moves() {
        Set<String> allowed = Set.of("SAVED > APPLIED", "APPLIED > INTERVIEW", "APPLIED > REJECTED", "INTERVIEW > OFFER", "INTERVIEW > REJECTED");
        List<String> wrong = new ArrayList<>();
        for (Status from : Status.values())
            for (Status to : Status.values()) {
                String move = from + " > " + to;
                if (from.canMoveTo(to) != allowed.contains(move)) wrong.add(move + (allowed.contains(move) ? " should be allowed" : " should not be allowed"));
            }
        Expect.equal(List.of(), wrong, "moves that are wrong");
    }

    @Check("moveTo changes the status and stores the day of the application")
    void entity() {
        JobApplication a = new JobApplication("Acme", "Java Developer");
        a.moveTo(Status.APPLIED, DAY);
        Expect.equal(Status.APPLIED, a.getStatus(), "the status");
        Expect.equal(DAY, a.getAppliedOn(), "appliedOn");
        a.moveTo(Status.INTERVIEW, DAY.plusDays(9));
        Expect.equal(DAY, a.getAppliedOn(), "appliedOn after the move to INTERVIEW, 9 days later");
    }

    @Check("A wrong move throws an IllegalMove and changes nothing")
    void illegal() {
        JobApplication a = new JobApplication("Acme", "Java Developer");
        Expect.throwsA(IllegalMove.class, () -> a.moveTo(Status.OFFER, DAY), "a move from SAVED to OFFER");
        Expect.equal(Status.SAVED, a.getStatus(), "the status afterwards");
        Expect.equal(null, a.getAppliedOn(), "appliedOn afterwards");
    }

    @Check("add saves an application, move changes it in the database")
    void move() {
        JobApplication a = service().add("Move Ltd", "Dev");
        Expect.equal(Status.SAVED, a.getStatus(), "the status after add");
        JobApplication moved = service().move(a.getId(), Status.APPLIED);
        Expect.equal(Status.APPLIED, moved.getStatus(), "the status that move returns");
        Expect.equal(Status.APPLIED, stored(a.getId()).getStatus(), "the status in the database");
        LocalDate today = LocalDate.now(Clock.systemUTC());
        LocalDate appliedOn = stored(a.getId()).getAppliedOn();
        Expect.that(appliedOn != null && !appliedOn.isBefore(today.minusDays(1)) && !appliedOn.isAfter(today), "appliedOn in the database should be today, it is " + appliedOn + ".");
    }

    @Check("A second application for the same job is refused, unless the first was rejected")
    void duplicates() {
        long id = service().add("Acme", "Java Developer").getId();
        Expect.throwsA(DuplicateApplication.class, () -> service().add("ACME", "java developer"), "add, for the same job in another case");
        service().add("Acme", "Tester");
        service().add("Other", "Java Developer");
        service().move(id, Status.APPLIED);
        service().move(id, Status.REJECTED);
        Expect.equal(Status.SAVED, service().add("Acme", "Java Developer").getStatus(), "the status of a new application after a rejection");
    }

    @Check("An application that isn't there")
    void notFound() {
        Expect.throwsA(ApplicationNotFound.class, () -> service().move(987_654, Status.APPLIED), "move with an unknown id");
    }
}
