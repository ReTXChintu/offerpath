package app;

import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

@SpringBootApplication
class App {
    /** {noop} means a password without a hash: for this exercise only. */
    @Bean
    UserDetailsService users() {
        return new InMemoryUserDetailsManager(
                User.withUsername("asha").password("{noop}pw-asha").roles("USER").build(),
                User.withUsername("admin").password("{noop}pw-admin").roles("ADMIN").build());
    }
}

@RestController
class JobController {
    @GetMapping("/jobs")
    String list() {
        return "jobs";
    }

    @GetMapping("/jobs/{id}")
    String one(@PathVariable long id) {
        return "job " + id;
    }

    @GetMapping("/jobs/drafts")
    String drafts() {
        return "drafts";
    }

    @PostMapping("/jobs")
    String add() {
        return "added";
    }

    @DeleteMapping("/jobs/{id}")
    String remove(@PathVariable long id) {
        return "removed " + id;
    }

    @GetMapping("/profile")
    String profile() {
        return "profile";
    }
}
