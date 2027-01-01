package app;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentSkipListMap;
import java.util.concurrent.atomic.AtomicLong;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.stereotype.Component;

@SpringBootApplication
class App {}

record Job(long id, String title, String company) {}

@Component
class JobStore {
    private final Map<Long, Job> jobs = new ConcurrentSkipListMap<>();
    private final AtomicLong ids = new AtomicLong();

    List<Job> all() {
        return List.copyOf(jobs.values());
    }

    Optional<Job> find(long id) {
        return Optional.ofNullable(jobs.get(id));
    }

    Job add(String title, String company) {
        Job job = new Job(ids.incrementAndGet(), title, company);
        jobs.put(job.id(), job);
        return job;
    }

    /** True when there was such a job. */
    boolean remove(long id) {
        return jobs.remove(id) != null;
    }
}
