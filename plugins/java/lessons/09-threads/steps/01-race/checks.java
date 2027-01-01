import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicInteger;
import lab.*;

class Checks {
    private record Result(Seats seats, int sold, List<String> log) {}

    /** So many people press "book" at the same moment. */
    private static Result rush(int seats, int people) throws Exception {
        List<String> log = new CopyOnWriteArrayList<>();
        Seats s = new Seats(seats, line -> {
            log.add(line);
            try {
                Thread.sleep(2);
            } catch (InterruptedException e) {
                throw new IllegalStateException(e);
            }
        });
        AtomicInteger sold = new AtomicInteger();
        CountDownLatch go = new CountDownLatch(1);
        Thread[] threads = new Thread[people];
        for (int i = 0; i < people; i++) {
            String name = "person " + i;
            threads[i] = new Thread(() -> {
                try {
                    go.await();
                } catch (InterruptedException e) {
                    return;
                }
                if (s.book(name)) sold.incrementAndGet();
            });
            threads[i].start();
        }
        go.countDown();
        for (Thread t : threads) t.join(3000);
        return new Result(s, sold.get(), log);
    }

    @Check("One person after the other")
    void single() {
        Seats s = new Seats(1, line -> {});
        Expect.equal(true, s.book("asha"), "the first booking of the last seat");
        Expect.equal(false, s.book("ravi"), "the second booking");
        Expect.equal(0, s.free(), "free()");
        Expect.equal(1, s.booked(), "booked()");
    }

    @Check("40 people for 5 seats at the same moment: exactly 5 get one")
    void rush() throws Exception {
        Result r = rush(5, 40);
        Expect.equal(5, r.sold(), "bookings that returned true");
        Expect.equal(0, r.seats().free(), "free()");
        Expect.equal(5, r.seats().booked(), "booked()");
    }

    @Check("The audit has one line per seat that was given")
    void audit() throws Exception {
        Result r = rush(3, 30);
        Expect.equal(3, r.log().size(), "lines in the audit for 3 seats and 30 people");
    }

    @Check("Enough seats for all: no booking gets lost")
    void enough() throws Exception {
        Result r = rush(60, 50);
        Expect.equal(50, r.sold(), "bookings that returned true");
        Expect.equal(50, r.seats().booked(), "booked()");
        Expect.equal(10, r.seats().free(), "free()");
    }
}
