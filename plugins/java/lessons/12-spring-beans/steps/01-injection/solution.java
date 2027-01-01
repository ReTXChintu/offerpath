package app;

import java.time.Clock;
import java.time.LocalDate;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;
import org.springframework.stereotype.Component;
import org.springframework.stereotype.Service;

@SpringBootApplication
class App {}

@Configuration
class TimeConfig {
    @Bean
    Clock clock() {
        return Clock.systemUTC();
    }
}

interface Mailer {
    String send(String to, String text);
}

@Component
@Primary
class SmtpMailer implements Mailer {
    @Override
    public String send(String to, String text) {
        return "smtp to " + to + ": " + text;
    }
}

@Component
class LogMailer implements Mailer {
    @Override
    public String send(String to, String text) {
        return "log for " + to + ": " + text;
    }
}

@Service
class ReminderService {
    private final Mailer mailer;
    private final Clock clock;

    ReminderService(Mailer mailer, Clock clock) {
        this.mailer = mailer;
        this.clock = clock;
    }

    String remind(String email) {
        return mailer.send(email, "Interview on " + LocalDate.now(clock).plusDays(1));
    }
}

@Service
class AuditService {
    private final Mailer mailer;

    AuditService(@Qualifier("logMailer") Mailer mailer) {
        this.mailer = mailer;
    }

    String record(String event) {
        return mailer.send("audit", event);
    }
}
