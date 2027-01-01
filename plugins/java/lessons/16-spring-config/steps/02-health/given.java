package app;

import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.stereotype.Component;

@SpringBootApplication
class App {}

@Component
class JobFeed {
    volatile long minutes = 5;

    /** Throws an IllegalStateException when the partner can't be reached. */
    long minutesSinceImport() {
        if (minutes < 0) throw new IllegalStateException("partner not reachable");
        return minutes;
    }
}
