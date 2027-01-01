package lab;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.boot.Banner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.diagnostics.FailureAnalysis;
import org.springframework.boot.diagnostics.FailureAnalysisReporter;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.io.DefaultResourceLoader;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Starts the learner's Spring Boot application: the real one, its web server on a free port of 127.0.0.1. */
public final class Spring implements FailureAnalysisReporter {
    static final JsonMapper JSON = JsonMapper.builder().disable(DeserializationFeature.FAIL_ON_NULL_FOR_PRIMITIVES).build();
    private static final Map<String, App> RUNNING = new LinkedHashMap<>();
    private static volatile String failure;
    private static volatile Throwable failedWith;

    /** Set for every application of the runner; the learner's application.properties win over them. */
    static final Map<String, Object> DEFAULTS = Map.ofEntries(
            Map.entry("spring.jmx.enabled", "false"),
            Map.entry("logging.level.root", "warn"),
            Map.entry("logging.level.app", "info"),
            Map.entry("logging.level.org.springframework.boot.diagnostics", "off"),
            Map.entry("logging.level.org.springframework.boot.SpringApplication", "off"),
            Map.entry("logging.level.org.springframework.boot.web.server.servlet.context", "error"),
            Map.entry("logging.level.org.springframework.context.annotation.AnnotationConfigApplicationContext", "error"),
            Map.entry("logging.pattern.console", "%-5level %logger{0}: %msg%n%throwable{3}"),
            Map.entry("spring.datasource.hikari.maximum-pool-size", "4"),
            Map.entry("spring.datasource.hikari.minimum-idle", "1"),
            Map.entry("spring.datasource.hikari.connection-timeout", "3000"),
            Map.entry("spring.jpa.open-in-view", "false"),
            Map.entry("spring.jpa.properties.hibernate.session_factory.statement_inspector", "lab.Sql"),
            Map.entry("server.tomcat.threads.max", "8"),
            Map.entry("server.tomcat.threads.min-spare", "2"),
            Map.entry("server.shutdown", "immediate"));

    /** A running application. The same class and settings give the same one for the whole job. */
    public static App start(Class<?> main, String... settings) {
        String key = main.getName() + " " + String.join(" ", settings);
        App app = RUNNING.get(key);
        if (app == null) RUNNING.put(key, app = launch(main, settings));
        return app;
    }

    private static App launch(Class<?> main, String... settings) {
        failure = null;
        SpringApplication sa = new SpringApplication(new DefaultResourceLoader(main.getClassLoader()), main);
        sa.setBannerMode(Banner.Mode.OFF);
        sa.setLogStartupInfo(false);
        sa.setRegisterShutdownHook(false);
        sa.setDefaultProperties(DEFAULTS);
        if (!Features.wanted("x.web.x")) sa.setWebApplicationType(WebApplicationType.NONE);
        List<String> args = new ArrayList<>(List.of("--server.port=0", "--server.address=127.0.0.1"));
        for (String s : settings) args.add("--" + s);
        try {
            return new App(sa.run(args.toArray(String[]::new)));
        } catch (Throwable e) {
            failedWith = e;
            throw e;
        }
    }

    static void closeAll() {
        for (App app : RUNNING.values()) {
            try {
                app.context.close();
                app.http.shutdownNow();
            } catch (RuntimeException e) {
                // a bean's own destroy method: not this check's business
            }
        }
        RUNNING.clear();
        failure = null;
        failedWith = null;
    }

    /** When this comes from an application that did not start: why, in Spring Boot's own words. Else null. */
    static String failure(Throwable t) {
        for (Throwable c = t; c != null; c = c.getCause() == c ? null : c.getCause())
            if (c == failedWith || String.valueOf(c.getMessage()).startsWith("Failed to load ApplicationContext")) return failure;
        return null;
    }

    @Override
    public void report(FailureAnalysis a) {
        failure = "Your application does not start. " + Expect.cut(a.getDescription().strip().replaceAll("\\n{2,}", "\n"), 900)
                + (a.getAction() == null ? "" : "\n" + Expect.cut(a.getAction().strip(), 400));
    }

    public static final class App {
        public final ConfigurableApplicationContext context;
        private final HttpClient http = HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(Duration.ofSeconds(5))
                .build();

        App(ConfigurableApplicationContext context) {
            this.context = context;
        }

        public <T> T bean(Class<T> type) {
            return context.getBean(type);
        }

        public Res get(String path, String... headers) throws Exception {
            return send("GET", path, null, headers);
        }

        public Res post(String path, String json, String... headers) throws Exception {
            return send("POST", path, json, headers);
        }

        public Res put(String path, String json, String... headers) throws Exception {
            return send("PUT", path, json, headers);
        }

        public Res patch(String path, String json, String... headers) throws Exception {
            return send("PATCH", path, json, headers);
        }

        public Res delete(String path, String... headers) throws Exception {
            return send("DELETE", path, null, headers);
        }

        /** headers: name, value, name, value… */
        public Res send(String method, String path, String json, String... headers) throws Exception {
            String port = context.getEnvironment().getProperty("local.server.port");
            HttpRequest.Builder b = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                    .timeout(Duration.ofSeconds(Main.TRAINING ? 600 : 10))
                    .method(method, json == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(json));
            if (json != null) b.header("content-type", "application/json");
            for (int i = 0; i + 1 < headers.length; i += 2) b.header(headers[i], headers[i + 1]);
            HttpResponse<String> r = http.send(b.build(), HttpResponse.BodyHandlers.ofString());
            Res res = new Res(method, path, r);
            System.out.println(res.line());
            return res;
        }
    }

    public static final class Res {
        public final int status;
        public final String body;
        private final String asked;
        private final HttpResponse<String> raw;

        Res(String method, String path, HttpResponse<String> raw) {
            this.asked = method + " " + path;
            this.raw = raw;
            this.status = raw.statusCode();
            this.body = raw.body() == null ? "" : raw.body();
        }

        String line() {
            return asked + " → " + status + (body.isEmpty() ? "" : "  " + Expect.cut(body, 400));
        }

        public String header(String name) {
            return raw.headers().firstValue(name).orElse(null);
        }

        /** Fails unless the answer has this status. */
        public Res expect(int wanted, String... why) {
            if (status != wanted)
                throw new CheckFailed(
                        asked + ": expected status " + wanted + ", got " + status + "."
                                + (body.isEmpty() ? "" : " Body: " + Expect.cut(body, 400))
                                + (why.length == 0 ? "" : "\n" + why[0]),
                        "" + wanted,
                        "" + status);
            return this;
        }

        public JsonNode json() {
            try {
                JsonNode n = JSON.readTree(body);
                if (n != null && !n.isMissingNode()) return n;
            } catch (RuntimeException e) {
                // below
            }
            throw new CheckFailed(asked + ": expected a JSON body, got " + (body.isEmpty() ? "an empty one" : Expect.show(body)) + ".");
        }

        /** The value at a JSON pointer ("/0/title") as text, or null when it isn't there. */
        public String at(String pointer) {
            JsonNode n = json().at(pointer);
            return n.isMissingNode() || n.isNull() ? null : n.isValueNode() ? n.asString() : n.toString();
        }
    }
}
