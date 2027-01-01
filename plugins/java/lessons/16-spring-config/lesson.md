---
id: spring-config
title: Configuration, profiles and Actuator
order: 16
minutes: 14
interviewWeight: 2
topics: [spring boot, application.properties, configurationproperties, profiles, actuator, health check, environment variables, externalized configuration]
---

## step properties
title: Typed settings and profiles
kind: code
lang: java
check: lib
minutes: 8

### concept
Settings live in `application.properties` (or `.yml`) and can be replaced from outside. From weak to strong:

1. `application.properties`
2. `application-prod.properties`, when the **profile** `prod` is active
3. **environment variables** (`SEARCH_MAX_RESULTS` for `search.max-results`)
4. command-line arguments (`--search.max-results=5`)

So the same jar runs everywhere, and secrets come in as environment variables, never in the repository.

`@Value("${search.max-results}")` reads a single one. For a group, bind a record: typed, validated, in one place:

```java
@ConfigurationProperties("mail")
@Validated
record MailSettings(
        @NotBlank String host,                 // mail.host
        @DefaultValue("25") int port,          // mail.port, or 25
        Duration timeout) {}                   // mail.timeout=5s
```

It becomes a bean through `@ConfigurationPropertiesScan` on the main class, or `@EnableConfigurationProperties(MailSettings.class)`. With `@Validated` a wrong value **stops the start**: better than an error at night.

`@Profile("prod")` on a bean creates it only in that profile; `@Profile("!prod")` in all others. Activate one with `spring.profiles.active=prod`.

### interview
Configuration is external: files, then profile files, then environment variables, then command-line arguments, each overriding the one before, so one artifact runs in every environment. I bind related settings to a validated ConfigurationProperties record, so a bad value stops the application at startup. Profiles switch beans or files per environment, but I use few of them. Secrets come from the environment or a vault.

### task
The files are given and can't be edited here:

```properties
# application.properties            # application-prod.properties
search.base-url=http://localhost    search.base-url=https://api.example.com
search.max-results=20               search.max-results=100
```

1. Bind them to the record `SearchSettings(baseUrl, maxResults, timeout)`. `timeout` is a `Duration` and is 2 seconds when it isn't set. An empty `baseUrl`, or a `maxResults` outside 1 to 500, must stop the start.
2. `SearchClient` gets the settings through its constructor and doesn't change otherwise.
3. In the profile `prod` the `Mailer` bean is the `SmtpMailer`, in all others the `ConsoleMailer`.

### hints
1. The prefix is the part before the point, and Spring matches max-results with maxResults by itself.
2. The record isn't a bean just because of its annotation. Either the main class scans for such records, or a configuration class names it.
3. The limits have no effect until the record is marked as validated.
4. Both mailers are components; an annotation on each says in which profile it exists. An exclamation mark means "not".

## step health
title: Actuator and a health check of your own
kind: code
lang: java
check: lib
minutes: 6

### concept
**Actuator** adds endpoints for operations, below `/actuator`:

- `health`: `UP` (200) or `DOWN` (503). Kubernetes and load balancers ask it. The database, the disk and others check themselves.
- `metrics` and `prometheus`: numbers from **Micrometer**, such as request times, the heap, the connection pool.
- `info`, `loggers` (change a log level while it runs), `env`, `heapdump`, …

Over HTTP only `health` is open by default, and that is good: `env` and `heapdump` can hand out secrets. Open what you need with `management.endpoints.web.exposure.include=health,prometheus`, and protect the rest.

Your own check is a bean:

```java
@Component
class DiskQuotaHealthIndicator implements HealthIndicator {      // shows as "diskQuota"
    public Health health() {
        return left() > 0
                ? Health.up().withDetail("left", left()).build()
                : Health.down().withDetail("reason", "quota used up").build();
    }
}
```

**Liveness and readiness** are two questions. Liveness, "is this process broken?": if so, Kubernetes restarts it. Readiness, "can it take requests now?": if not, it gets none. A database that is down belongs to readiness; in liveness it would restart all your healthy pods in a loop.

### interview
Actuator gives health, metrics and more. I expose only health and the Prometheus endpoint, and never env or heapdump to the public. I write a HealthIndicator for a dependency the service can't work without. For Kubernetes I use the liveness and readiness groups: external dependencies belong at most in readiness, because a failing liveness probe restarts the pod, and that doesn't repair a database.

### task
The bean `JobFeed` fetches jobs from partners. Write a health check that appears as **`jobFeed`** in `/actuator/health`:

- `UP` when the last import is at most 60 minutes old, with the detail `minutesSinceImport`
- `DOWN` when it is older, with the same detail
- `DOWN` with the detail `error` when `feed.minutesSinceImport()` throws; the endpoint itself must still answer

(The given `application.properties` shows the details to everybody.)

### hints
1. The name in the answer is the bean's name without the ending HealthIndicator. So the class name in the starter is right already; what it lacks is the interface, and being a bean.
2. Compute the minutes once, then decide between up and down; the detail is the same for both.
3. Health.down has a form that takes an exception and writes the detail for you.
