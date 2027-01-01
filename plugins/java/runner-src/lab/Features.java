package lab;

import java.util.List;
import org.springframework.boot.autoconfigure.AutoConfigurationImportFilter;
import org.springframework.boot.autoconfigure.AutoConfigurationMetadata;

/**
 * Every starter is on the runner's class path, but a step has only the ones
 * it names (runner.json `spring`): this filter (META-INF/spring.factories)
 * takes out the auto-configuration of the others, as if their starter were
 * not in the project.
 */
public final class Features implements AutoConfigurationImportFilter {
    private static volatile List<String> on = List.of();

    static void set(List<String> parts) {
        on = parts == null ? List.of() : parts;
    }

    private static final List<String> JPA = List.of(
            ".jdbc.", ".hibernate.", ".jpa.", ".data.", ".transaction.", ".sql.", ".persistence.", ".h2.", ".h2console.");

    @Override
    public boolean[] match(String[] names, AutoConfigurationMetadata metadata) {
        boolean[] keep = new boolean[names.length];
        for (int i = 0; i < names.length; i++) keep[i] = names[i] != null && wanted(names[i]);
        return keep;
    }

    static boolean wanted(String name) {
        if (name.contains(".security.")) return on.contains("security") && (on.contains("actuator") || !name.contains(".actuate."));
        if (name.contains(".actuate.") || name.contains(".micrometer.") || name.contains(".health."))
            return on.contains("actuator") && (on.contains("jpa") || JPA.stream().noneMatch(name::contains));
        if (JPA.stream().anyMatch(name::contains)) return on.contains("jpa");
        if (name.contains(".web") || name.contains(".tomcat.") || name.contains(".servlet.") || name.contains(".http."))
            return on.contains("web");
        return true;
    }
}
