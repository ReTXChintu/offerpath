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
@ConfigurationPropertiesScan
class App {}

@ConfigurationProperties("search")
@Validated
record SearchSettings(
        @NotBlank String baseUrl,
        @Min(1) @Max(500) int maxResults,
        @DefaultValue("2s") Duration timeout) {}

@Component
class SearchClient {
    private final SearchSettings settings;

    SearchClient(SearchSettings settings) {
        this.settings = settings;
    }

    String describe() {
        return settings.baseUrl() + " max " + settings.maxResults() + " timeout " + settings.timeout().toMillis() + " ms";
    }
}

interface Mailer {
    String name();
}

@Component
@Profile("prod")
class SmtpMailer implements Mailer {
    @Override
    public String name() {
        return "smtp";
    }
}

@Component
@Profile("!prod")
class ConsoleMailer implements Mailer {
    @Override
    public String name() {
        return "console";
    }
}
