package app;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import java.time.Duration;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import org.springframework.validation.annotation.Validated;

@SpringBootApplication
class App {}

record SearchSettings(String baseUrl, int maxResults, Duration timeout) {}

@Component
class SearchClient {
    private final SearchSettings settings = new SearchSettings("http://localhost", 20, Duration.ofSeconds(2));

    String describe() {
        return settings.baseUrl() + " max " + settings.maxResults() + " timeout " + settings.timeout().toMillis() + " ms";
    }
}

interface Mailer {
    String name();
}

@Component
class SmtpMailer implements Mailer {
    @Override
    public String name() {
        return "smtp";
    }
}

class ConsoleMailer implements Mailer {
    @Override
    public String name() {
        return "console";
    }
}
