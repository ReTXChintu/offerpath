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

interface Mailer {
    String send(String to, String text);
}

class SmtpMailer implements Mailer {
    @Override
    public String send(String to, String text) {
        return "smtp to " + to + ": " + text;
    }
}

class LogMailer implements Mailer {
    @Override
    public String send(String to, String text) {
        return "log for " + to + ": " + text;
    }
}

class ReminderService {
    private final Mailer mailer = new SmtpMailer();
    private final Clock clock = Clock.systemUTC();

    String remind(String email) {
        return mailer.send(email, "Interview on " + LocalDate.now(clock).plusDays(1));
    }
}

class AuditService {
    private final Mailer mailer = new LogMailer();

    String record(String event) {
        return mailer.send("audit", event);
    }
}
