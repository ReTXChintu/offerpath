package app;

import java.time.Clock;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

@SpringBootApplication
class App {
    @Bean
    Clock clock() {
        return Clock.systemUTC();
    }
}

class IllegalMove extends RuntimeException {
    IllegalMove(Status from, Status to) {
        super("An application can't move from " + from + " to " + to);
    }
}

class DuplicateApplication extends RuntimeException {
    DuplicateApplication(String company, String title) {
        super("There is already an application for " + title + " at " + company);
    }
}

class ApplicationNotFound extends RuntimeException {
    ApplicationNotFound(long id) {
        super("There is no application " + id);
    }
}
