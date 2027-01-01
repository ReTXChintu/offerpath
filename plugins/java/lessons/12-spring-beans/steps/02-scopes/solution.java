package app;

import java.util.ArrayList;
import java.util.List;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Scope;
import org.springframework.stereotype.Component;
import org.springframework.stereotype.Service;

@SpringBootApplication
class App {}

@Component
class Numbering {
    String label(int i) {
        return "#" + i;
    }
}

@Component
@Scope("prototype")
class ReportBuilder {
    private final Numbering numbering;
    private final List<String> lines = new ArrayList<>();

    ReportBuilder(Numbering numbering) {
        this.numbering = numbering;
    }

    void add(String line) {
        lines.add(numbering.label(lines.size() + 1) + " " + line);
    }

    String build() {
        return String.join(", ", lines);
    }
}

@Service
class ReportService {
    private final ObjectProvider<ReportBuilder> builders;

    ReportService(ObjectProvider<ReportBuilder> builders) {
        this.builders = builders;
    }

    String create(List<String> lines) {
        ReportBuilder builder = builders.getObject();
        lines.forEach(builder::add);
        return builder.build();
    }
}
