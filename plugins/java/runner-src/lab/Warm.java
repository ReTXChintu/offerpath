package lab;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.persistence.autoconfigure.EntityScan;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** A small application started once before the first Spring step, so that step's own start is quick. */
@Configuration
@EnableAutoConfiguration
@EntityScan(basePackageClasses = Warm.class)
@EnableJpaRepositories(considerNestedRepositories = true, basePackageClasses = Warm.class)
class Warm {
    @Entity
    static class Thing {
        @Id
        @GeneratedValue
        Long id;

        String name = "warm";
    }

    interface Things extends JpaRepository<Thing, Long> {}

    record View(long count) {}

    @RestController
    static class Web {
        private final Things things;

        Web(Things things) {
            this.things = things;
        }

        @GetMapping("/warm")
        View get() {
            things.save(new Thing());
            return new View(things.count());
        }
    }

    private static boolean done;

    static synchronized void spring() throws Exception {
        if (done) return;
        done = true;
        Features.set(java.util.List.of("web", "jpa"));
        try {
            Spring.start(Warm.class).get("/warm");
        } finally {
            Spring.closeAll();
            Features.set(null);
            Out.clear();
        }
    }
}
