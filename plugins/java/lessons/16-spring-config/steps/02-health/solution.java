package app;

import org.springframework.boot.health.contributor.Health;
import org.springframework.boot.health.contributor.HealthIndicator;
import org.springframework.stereotype.Component;

// Given: the bean JobFeed with long minutesSinceImport(); it throws when the partner can't be reached

@Component
class JobFeedHealthIndicator implements HealthIndicator {
    private static final long MAX_MINUTES = 60;

    private final JobFeed feed;

    JobFeedHealthIndicator(JobFeed feed) {
        this.feed = feed;
    }

    @Override
    public Health health() {
        try {
            long minutes = feed.minutesSinceImport();
            Health.Builder health = minutes <= MAX_MINUTES ? Health.up() : Health.down();
            return health.withDetail("minutesSinceImport", minutes).build();
        } catch (RuntimeException e) {
            return Health.down(e).build();
        }
    }
}
