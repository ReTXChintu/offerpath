import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.Semaphore;

// Given: interface Api { String load(int id) throws Exception; }     blocks for about 30 ms

class Loader {
    private static final int MAX_AT_ONCE = 20;

    static List<String> loadAll(List<Integer> ids, Api api) throws Exception {
        Semaphore permits = new Semaphore(MAX_AT_ONCE);
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            List<Future<String>> futures = new ArrayList<>();
            for (int id : ids) {
                futures.add(executor.submit(() -> {
                    permits.acquire();
                    try {
                        return api.load(id);
                    } finally {
                        permits.release();
                    }
                }));
            }
            List<String> results = new ArrayList<>();
            for (Future<String> future : futures) results.add(future.get());
            return results;
        }
    }
}
