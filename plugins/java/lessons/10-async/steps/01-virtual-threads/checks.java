import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.IntStream;
import lab.*;

class Checks {
    private static final class SlowApi implements Api {
        final AtomicInteger running = new AtomicInteger();
        final AtomicInteger most = new AtomicInteger();
        final AtomicInteger calls = new AtomicInteger();

        @Override
        public String load(int id) throws Exception {
            calls.incrementAndGet();
            int now = running.incrementAndGet();
            most.accumulateAndGet(now, Math::max);
            try {
                Thread.sleep(id % 2 == 0 ? 35 : 20);
                if (id < 0) throw new IllegalStateException("no job " + id);
                return "job " + id;
            } finally {
                running.decrementAndGet();
            }
        }
    }

    private static List<Integer> ids(int n) {
        return IntStream.range(0, n).boxed().toList();
    }

    @Check("The results come in the order of the ids")
    void order() throws Exception {
        Expect.equal(List.of("job 4", "job 1", "job 2", "job 1"), Loader.loadAll(List.of(4, 1, 2, 1), new SlowApi()), "loadAll([4, 1, 2, 1])");
        Expect.equal(List.of(), Loader.loadAll(List.of(), new SlowApi()), "loadAll([])");
    }

    @Check("100 loads run at the same time, at most 20 at once")
    void parallel() throws Exception {
        SlowApi api = new SlowApi();
        List<String> got = Loader.loadAll(ids(100), api);
        Expect.equal(100, got.size(), "number of results");
        Expect.that(api.most.get() > 1, "The calls ran one after another.");
        Expect.that(api.most.get() <= 20, api.most.get() + " calls ran at once; the service refuses more than 20.");
        Expect.that(api.most.get() >= 10, "Only " + api.most.get() + " calls ran at once; up to 20 are allowed, and 100 were waiting.");
    }

    @Check("A failed load reaches the caller")
    void failure() {
        Expect.throwsA(Exception.class, () -> Loader.loadAll(List.of(1, -5, 2), new SlowApi()), "loadAll with one id that fails");
    }

    @Check("After failures there are still permits for the others")
    void afterFailures() {
        SlowApi api = new SlowApi();
        List<Integer> bad = IntStream.range(0, 60).mapToObj(i -> i < 30 ? -1 - i : i).toList();
        Expect.throwsA(Exception.class, () -> Loader.loadAll(bad, api), "loadAll with 30 failing ids and 30 good ones");
    }

    @Check("No thread is left behind")
    void closed() throws Exception {
        int before = Thread.currentThread().getThreadGroup().activeCount();
        Loader.loadAll(ids(30), new SlowApi());
        int after = before + 1;
        for (int i = 0; i < 40 && after > before; i++) {
            Thread.sleep(25);
            after = Thread.currentThread().getThreadGroup().activeCount();
        }
        Expect.that(after <= before, (after - before) + " threads are still waiting for work after loadAll returned. Who closes the executor?");
    }
}
