import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicInteger;
import lab.*;

class Checks {
    private static void sleep() {
        try {
            Thread.sleep(2);
        } catch (InterruptedException e) {
            throw new IllegalStateException(e);
        }
    }

    @Check("One after the other: three tries, then no more")
    void single() {
        LoginLimiter l = new LoginLimiter(3, () -> {});
        Expect.equal(true, l.allow("asha") && l.allow("asha") && l.allow("asha"), "the first three tries");
        Expect.equal(false, l.allow("asha"), "the fourth try");
        Expect.equal(3, l.used("asha"), "used(\"asha\")");
        Expect.equal(0, l.used("ravi"), "used(\"ravi\")");
    }

    @Check("50 tries for each of two users at the same moment: 5 each")
    void attack() throws Exception {
        AtomicInteger pauses = new AtomicInteger();
        LoginLimiter l = new LoginLimiter(5, () -> {
            pauses.incrementAndGet();
            sleep();
        });
        AtomicInteger asha = new AtomicInteger(), ravi = new AtomicInteger();
        CountDownLatch go = new CountDownLatch(1);
        Thread[] threads = new Thread[100];
        for (int i = 0; i < threads.length; i++) {
            boolean first = i % 2 == 0;
            threads[i] = new Thread(() -> {
                try {
                    go.await();
                } catch (InterruptedException e) {
                    return;
                }
                if (l.allow(first ? "asha" : "ravi")) (first ? asha : ravi).incrementAndGet();
            });
            threads[i].start();
        }
        go.countDown();
        for (Thread t : threads) t.join(3000);
        Expect.equal(5, asha.get(), "tries allowed for asha");
        Expect.equal(5, ravi.get(), "tries allowed for ravi");
        Expect.equal(5, l.used("asha"), "used(\"asha\")");
        Expect.equal(10, pauses.get(), "calls of pause.run()");
    }
}
