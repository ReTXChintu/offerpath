import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Function;
import lab.*;

class Checks {
    private static void together(int threads, Runnable work) throws Exception {
        CountDownLatch go = new CountDownLatch(1);
        Thread[] all = new Thread[threads];
        for (int i = 0; i < threads; i++) {
            all[i] = new Thread(() -> {
                try {
                    go.await();
                } catch (InterruptedException e) {
                    return;
                }
                work.run();
            });
            all[i].setDaemon(true);
            all[i].start();
        }
        go.countDown();
        for (Thread t : all) t.join(4000);
    }

    @Check("One thread: loaded once, then from the cache")
    void single() {
        CompanyCache cache = new CompanyCache();
        int[] loads = new int[1];
        Function<Long, String> loader = id -> "company " + id + " load " + ++loads[0];
        Expect.equal("company 7 load 1", cache.get(7, loader), "the first get(7)");
        Expect.equal("company 7 load 1", cache.get(7, loader), "the second get(7)");
        Expect.equal("company 8 load 2", cache.get(8, loader), "get(8)");
    }

    @Check("30 threads ask for the same company: one load")
    void stampede() throws Exception {
        CompanyCache cache = new CompanyCache();
        AtomicInteger loads = new AtomicInteger();
        together(30, () -> cache.get(7, id -> {
            loads.incrementAndGet();
            try {
                Thread.sleep(20);
            } catch (InterruptedException e) {
                throw new IllegalStateException(e);
            }
            return "company 7";
        }));
        Expect.equal(1, loads.get(), "loads of company 7 when 30 threads ask at the same moment");
    }

    @Check("visits: 0 for a company nobody looked at")
    void none() {
        Expect.equal(0, new CompanyCache().visits(5), "visits(5)");
    }

    @Check("160,000 visits from 8 threads: none is lost")
    void counts() throws Exception {
        CompanyCache cache = new CompanyCache();
        together(8, () -> {
            for (int i = 0; i < 20_000; i++) cache.count(i % 2);
        });
        Expect.equal(80_000, cache.visits(0), "visits(0)");
        Expect.equal(80_000, cache.visits(1), "visits(1)");
    }
}
