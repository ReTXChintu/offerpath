---
id: spring-beans
title: "Spring: beans and injection"
order: 12
minutes: 16
interviewWeight: 3
topics: [spring, spring boot, bean, dependency injection, inversion of control, applicationcontext, component, qualifier, primary, scope, singleton, prototype, auto-configuration]
---

## concept
From here on the steps start a **real Spring Boot 4.2** application: your classes are compiled, Spring looks through the package `app`, and the checks talk to the running application. The first Spring check after opening the lab takes some seconds longer, while Spring warms up.

**Spring** is the framework (the container, web, transactions). **Spring Boot** sets it up: *starters* bring matching libraries, *auto-configuration* creates the usual beans depending on what is on the class path, and a web server is built in. `@SpringBootApplication` on the main class stands for three things: this is a configuration class, turn auto-configuration on, and scan this package and those below it for components. If you know NestJS, much will look familiar; it took many ideas from Spring.

## step injection
title: Beans and constructor injection
kind: code
lang: java
check: lib
minutes: 9

### concept
**Inversion of control**: a class doesn't create what it needs, it says so in its constructor. The container (the **ApplicationContext**) creates the objects, called **beans**, and passes them in.

Two ways to make a bean:

```java
@Service                                      // on your own class; @Component, @Repository and
class PriceService {                          // @RestController work the same way
    private final TaxRates rates;

    PriceService(TaxRates rates) {            // the only constructor: no @Autowired needed
        this.rates = rates;
    }
}

@Configuration
class AppConfig {
    @Bean                                     // for a class that isn't yours
    ObjectMapper mapper() { return new ObjectMapper(); }
}
```

Spring injects **by type**. If two beans fit, the application doesn't start ("expected single matching bean but found 2"). Then you say which: `@Primary` on the usual one, and `@Qualifier("beanName")` at the parameter that wants another. A bean's name is its class name with a small first letter: `smtpMailer`.

**Constructor injection, not field injection.** An `@Autowired` on a private field works too, but then the field can't be `final`, a unit test can't make the object with `new`, and nobody notices when a class wants eleven things.

### interview
Inversion of control means the container creates the objects and wires them; dependency injection is how they get their collaborators. I use constructor injection: the fields are final, the object is complete once it exists, and a unit test can pass fakes with plain new. For several beans of one type I use Primary for the default and Qualifier for the exception. Third-party classes become beans through a Bean method in a configuration class.

### task
Today `ReminderService` makes its own helpers with `new`, so nobody can test it. Change the code so that Spring does the wiring:

1. `SmtpMailer`, `LogMailer`, `ReminderService` and `AuditService` are beans.
2. `ReminderService` gets a `Mailer` and a `java.time.Clock` through its constructor, in this order. Whoever asks for a `Mailer` without more words gets the `SmtpMailer`.
3. `AuditService` gets a `Mailer` through its constructor, and it must be the `LogMailer`.
4. `Clock` is a class of the JDK: make a bean of `Clock.systemUTC()` in a configuration class.

### hints
1. Put a stereotype annotation on each of the four classes, and replace each `new` by a constructor parameter that is stored in a final field.
2. Two beans are a Mailer now. One annotation on the class makes it the default choice; another one, on the parameter, picks a bean by its name.
3. You can't write an annotation on the Clock class itself. A method that returns it, in a class marked as configuration, does the job; the main class counts as one too.

## step scopes
title: Scopes, and a prototype in a singleton
kind: code
lang: java
check: lib
minutes: 7

### concept
A bean is a **singleton** by default: one object per application, used by all request threads at the same time. So a service must not keep anything of one request in a field. In this service two users would overwrite each other:

```java
@Service
class SearchService {
    private String currentUser;        // ✗ shared by every request
}
```

Other scopes: **`prototype`** (a new object at each request to the container), and in web applications **`request`** and `session`.

The trap: a prototype that is **injected into a singleton** is created once, when the singleton is made. After that it behaves like a singleton too. To get a new one each time, inject an **`ObjectProvider<T>`** and ask it: `provider.getObject()`. (For the web scopes Spring can inject a **proxy** that finds the right object at each call: `@RequestScope` does so.)

Often the simplest answer is no bean at all: an object with state for one operation can be made with `new`.

### interview
Spring beans are singletons by default, so they're shared between threads and must be stateless, or guard their state. A prototype bean injected into a singleton is created only once, so I inject an ObjectProvider and call getObject for a fresh one. Request scope works through a proxy. Data of one request I pass as parameters or keep in local variables instead of fields.

### task
`ReportService.create(lines)` uses a `ReportBuilder`, which collects lines in a field. It is a prototype bean, and still the second report contains the lines of the first.

Change `ReportService` so that each call works with a **new** `ReportBuilder` from the container. Leave `ReportBuilder` as it is (it needs the bean `Numbering`, so `new ReportBuilder()` is no way out).

### hints
1. How often does Spring call the constructor of ReportService? As often it creates the builder that goes into it.
2. Ask for something that can hand out builders, instead of for one builder.
3. Take one builder from the provider at the start of each call and keep it in a local variable.
